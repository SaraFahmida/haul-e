import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  CorpusDocumentRecord,
  RagCategory,
  RetrievedSourceChunk,
} from '../../src/domain/aiTypes.ts';
import {
  EMBEDDING_MODEL,
  getGeminiClient,
  normalizeGeminiError,
} from '../geminiClient.ts';
import { RAG_CORPUS_DOCUMENTS } from './corpusData.ts';

interface EmbeddingCacheFile {
  model: string;
  entries: Record<
    string,
    {
      docId: string;
      contentHash: string;
      vector: number[];
      updatedAt: string;
    }
  >;
}

const DEFAULT_CACHE_DIR = path.resolve(process.cwd(), 'data');
const DEFAULT_CACHE_PATH = path.join(DEFAULT_CACHE_DIR, 'embeddings-cache.json');

type EmbedFn = (texts: string[]) => Promise<number[][]>;

let customEmbedFnForTesting: EmbedFn | null = null;
let customCachePathForTesting: string | null = null;
let useDiskCacheWithTesting = false;

const memoryVectors = new Map<string, { contentHash: string; vector: number[] }>();
const queryVectorCache = new Map<string, number[]>();
const MAX_QUERY_CACHE_SIZE = 200;

let indexBuildPromise: Promise<void> | null = null;

export function __setEmbedFnForTesting(
  fn: EmbedFn | null,
  options?: { cachePath?: string; useDiskCache?: boolean },
): void {
  customEmbedFnForTesting = fn;
  customCachePathForTesting = options?.cachePath ?? null;
  useDiskCacheWithTesting = Boolean(options?.useDiskCache);
  memoryVectors.clear();
  queryVectorCache.clear();
  indexBuildPromise = null;
}

export function sha256Text(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dot / denom;
}

export function buildEmbeddableText(doc: CorpusDocumentRecord): string {
  const tags = doc.cuisineTags?.length ? ` Tags: ${doc.cuisineTags.join(', ')}.` : '';
  return `[${doc.categoryLabel}] ${doc.title} (${doc.publisher}).${tags} ${doc.content}`;
}

/**
 * Prevents unrelated Category A recipes from substantiating a different cuisine's recipe.
 */
export function isCategoryADocCompatibleWithCuisine(
  doc: { category: RagCategory; cuisineTags?: string[] },
  targetCuisine?: string,
  customCuisineLabel?: string,
): boolean {
  if (doc.category !== 'A_RECIPE') return true;
  const rawTarget = (customCuisineLabel || targetCuisine || '').trim().toLowerCase();
  if (!rawTarget || rawTarget === 'mixed' || rawTarget === 'any' || rawTarget === 'all') {
    return true;
  }

  const tags = (doc.cuisineTags ?? []).map((t) => t.trim().toLowerCase());
  if (tags.length === 0) return false;

  if (tags.includes(rawTarget)) {
    return true;
  }

  // Allow generic 'Other' only when target cuisine is literally 'other' (not a named custom cuisine)
  if (rawTarget === 'other' && tags.includes('other')) {
    return true;
  }

  return false;
}

async function callSingleEmbed(text: string): Promise<number[]> {
  if (customEmbedFnForTesting) {
    const res = await customEmbedFnForTesting([text]);
    if (!Array.isArray(res) || !Array.isArray(res[0]) || res[0].length === 0) {
      throw new Error('Test embedder returned an empty embedding vector.');
    }
    return res[0];
  }

  const ai = getGeminiClient();
  try {
    const response = await ai.models.embedContent({
      model: EMBEDDING_MODEL,
      contents: text,
    });
    const values = response.embeddings?.[0]?.values;
    if (!Array.isArray(values) || values.length === 0) {
      throw new Error('Empty embedding vector returned by Gemini.');
    }
    return values;
  } catch (err) {
    throw normalizeGeminiError(err);
  }
}

async function getOrEmbedQueryVector(query: string): Promise<number[]> {
  const cacheKey = `${EMBEDDING_MODEL}:${sha256Text(query)}`;
  const cached = queryVectorCache.get(cacheKey);
  if (cached) {
    return cached;
  }
  const vec = await callSingleEmbed(query);
  if (queryVectorCache.size >= MAX_QUERY_CACHE_SIZE) {
    const firstKey = queryVectorCache.keys().next().value;
    if (firstKey) queryVectorCache.delete(firstKey);
  }
  queryVectorCache.set(cacheKey, vec);
  return vec;
}

function resolveCachePath(): string {
  return customCachePathForTesting ?? DEFAULT_CACHE_PATH;
}

function shouldUseDiskCache(): boolean {
  return !customEmbedFnForTesting || useDiskCacheWithTesting;
}

async function readCacheFile(cachePath: string): Promise<EmbeddingCacheFile> {
  try {
    const raw = await fs.readFile(cachePath, 'utf8');
    const parsed = JSON.parse(raw) as EmbeddingCacheFile;
    if (
      parsed &&
      parsed.model === EMBEDDING_MODEL &&
      parsed.entries &&
      typeof parsed.entries === 'object'
    ) {
      return parsed;
    }
  } catch {
    // Missing or unreadable cache triggers fresh build
  }
  return { model: EMBEDDING_MODEL, entries: {} };
}

async function writeCacheFile(cachePath: string, cache: EmbeddingCacheFile): Promise<void> {
  await fs.mkdir(path.dirname(cachePath), { recursive: true });
  await fs.writeFile(cachePath, JSON.stringify(cache), 'utf8');
}

export async function ensureVectorIndexReady(): Promise<{
  totalDocs: number;
  cachedHits: number;
  newlyIndexed: number;
}> {
  const allPresentInMemory = RAG_CORPUS_DOCUMENTS.every((doc) => {
    const hash = sha256Text(buildEmbeddableText(doc));
    return memoryVectors.get(doc.docId)?.contentHash === hash;
  });
  if (allPresentInMemory) {
    return {
      totalDocs: RAG_CORPUS_DOCUMENTS.length,
      cachedHits: RAG_CORPUS_DOCUMENTS.length,
      newlyIndexed: 0,
    };
  }

  let cachedHits = 0;
  let newlyIndexed = 0;

  if (!indexBuildPromise) {
    indexBuildPromise = (async () => {
      const cachePath = resolveCachePath();
      const persistDisk = shouldUseDiskCache();
      const diskCache = persistDisk
        ? await readCacheFile(cachePath)
        : { model: EMBEDDING_MODEL, entries: {} };

      const missingDocs: Array<{ doc: CorpusDocumentRecord; hash: string; text: string }> = [];

      for (const doc of RAG_CORPUS_DOCUMENTS) {
        const text = buildEmbeddableText(doc);
        const hash = sha256Text(text);
        const cacheKey = `${EMBEDDING_MODEL}:${doc.docId}:${hash}`;
        const cached = diskCache.entries[cacheKey];
        if (cached && Array.isArray(cached.vector) && cached.vector.length > 0) {
          memoryVectors.set(doc.docId, { contentHash: hash, vector: cached.vector });
          cachedHits += 1;
        } else {
          missingDocs.push({ doc, hash, text });
        }
      }

      if (missingDocs.length > 0) {
        let dirtyCount = 0;
        try {
          for (const item of missingDocs) {
            const vector = await callSingleEmbed(item.text);
            memoryVectors.set(item.doc.docId, { contentHash: item.hash, vector });
            newlyIndexed += 1;

            if (persistDisk) {
              const cacheKey = `${EMBEDDING_MODEL}:${item.doc.docId}:${item.hash}`;
              diskCache.entries[cacheKey] = {
                docId: item.doc.docId,
                contentHash: item.hash,
                vector,
                updatedAt: new Date().toISOString(),
              };
              dirtyCount += 1;
              // Incremental checkpoint flush every 3 documents to preserve progress on partial failure
              if (dirtyCount >= 3) {
                await writeCacheFile(cachePath, diskCache);
                dirtyCount = 0;
              }
            }
          }
        } finally {
          // Always persist any completed indexing progress even if a subsequent document failed
          if (persistDisk && dirtyCount > 0) {
            await writeCacheFile(cachePath, diskCache).catch(() => {
              // Avoid masking original indexing error if final flush fails
            });
          }
        }
      }
    })();
  }

  try {
    await indexBuildPromise;
  } finally {
    indexBuildPromise = null;
  }

  return {
    totalDocs: RAG_CORPUS_DOCUMENTS.length,
    cachedHits,
    newlyIndexed,
  };
}

export async function retrieveTopK(
  query: string,
  options?: {
    topK?: number;
    categories?: RagCategory[];
    minSimilarity?: number;
    cuisineFilter?: string;
  },
): Promise<RetrievedSourceChunk[]> {
  await ensureVectorIndexReady();
  const queryVector = await getOrEmbedQueryVector(query);
  const topK = options?.topK ?? 5;
  const minSimilarity = options?.minSimilarity ?? 0.2;
  const categorySet = options?.categories ? new Set<RagCategory>(options.categories) : null;

  const scored: RetrievedSourceChunk[] = [];

  for (const doc of RAG_CORPUS_DOCUMENTS) {
    if (categorySet && !categorySet.has(doc.category)) {
      continue;
    }
    if (
      options?.cuisineFilter &&
      doc.category === 'A_RECIPE' &&
      !isCategoryADocCompatibleWithCuisine(doc, options.cuisineFilter)
    ) {
      continue;
    }

    const entry = memoryVectors.get(doc.docId);
    if (!entry) continue;
    const score = cosineSimilarity(queryVector, entry.vector);
    if (score < minSimilarity) continue;

    scored.push({
      docId: doc.docId,
      category: doc.category,
      categoryLabel: doc.categoryLabel,
      title: doc.title,
      publisher: doc.publisher,
      url: doc.url,
      accessedAt: doc.accessedAt,
      reuseLicenseNotes: doc.reuseLicenseNotes,
      statusNote: doc.statusNote,
      cuisineTags: doc.cuisineTags,
      excerpt: doc.content.length > 320 ? `${doc.content.slice(0, 317)}...` : doc.content,
      content: doc.content,
      similarityScore: Number(score.toFixed(4)),
    });
  }

  scored.sort((a, b) => b.similarityScore - a.similarityScore);
  return scored.slice(0, topK);
}

export function getCorpusSummaryByCategory() {
  const counts: Record<RagCategory, number> = {
    A_RECIPE: 0,
    B_FOOD_SAFETY: 0,
    C_SUBSTITUTION: 0,
    D_CUISINE_TECHNIQUE: 0,
  };
  for (const doc of RAG_CORPUS_DOCUMENTS) {
    const cat: RagCategory = doc.category;
    counts[cat] = counts[cat] + 1;
  }
  return {
    totalDocuments: RAG_CORPUS_DOCUMENTS.length,
    embeddingModel: EMBEDDING_MODEL,
    counts,
    documents: RAG_CORPUS_DOCUMENTS.map((d) => ({
      docId: d.docId,
      category: d.category,
      categoryLabel: d.categoryLabel,
      title: d.title,
      publisher: d.publisher,
      url: d.url,
      accessedAt: d.accessedAt,
      reuseLicenseNotes: d.reuseLicenseNotes,
      statusNote: d.statusNote,
      cuisineTags: d.cuisineTags ?? [],
    })),
  };
}
