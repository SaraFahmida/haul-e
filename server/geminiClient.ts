import 'dotenv/config';
import { GoogleGenAI } from '@google/genai';
import type { TokenUsageMetadata } from '../src/domain/aiTypes.ts';

export const GENERATION_MODEL = process.env.GEMINI_GENERATION_MODEL?.trim() || 'gemini-3.5-flash-lite';
export const EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL?.trim() || 'gemini-embedding-2';

export interface HttpErrorLike extends Error {
  status: number;
  code: string;
  details?: unknown;
}

export function createHttpError(
  status: number,
  code: string,
  message: string,
  details?: unknown,
): HttpErrorLike {
  const err = new Error(message) as HttpErrorLike;
  err.status = status;
  err.code = code;
  if (details !== undefined) {
    err.details = details;
  }
  return err;
}

export function getGeminiApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return key;
}

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw createHttpError(
      503,
      'MISSING_GEMINI_API_KEY',
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in AI Studio Secrets or environment variables to use live AI planning and chat.',
    );
  }
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedKey = apiKey;
  }
  return cachedClient;
}

export function extractTokenUsage(raw: unknown): TokenUsageMetadata | null {
  if (!raw || typeof raw !== 'object') return null;
  const u = raw as Record<string, unknown>;
  const out: TokenUsageMetadata = {};
  if (typeof u.promptTokenCount === 'number') out.promptTokenCount = u.promptTokenCount;
  if (typeof u.candidatesTokenCount === 'number') out.candidatesTokenCount = u.candidatesTokenCount;
  if (typeof u.totalTokenCount === 'number') out.totalTokenCount = u.totalTokenCount;
  if (typeof u.thoughtsTokenCount === 'number') out.thoughtsTokenCount = u.thoughtsTokenCount;
  return Object.keys(out).length > 0 ? out : null;
}

export function normalizeGeminiError(err: unknown): HttpErrorLike {
  if (err && typeof err === 'object' && 'status' in err && 'code' in err) {
    return err as HttpErrorLike;
  }
  const msg = err instanceof Error ? err.message : String(err);
  const statusMatch = msg.match(/\b(400|401|403|404|429|500|503|504)\b/);
  const statusNum = statusMatch ? Number(statusMatch[1]) : 500;

  if (statusNum === 429 || /rate limit|quota|resource exhausted/i.test(msg)) {
    return createHttpError(
      429,
      'RATE_LIMITED',
      'Gemini API rate limit or quota reached. Please wait a moment and try again.',
      { rawMessage: msg },
    );
  }
  if (statusNum === 401 || statusNum === 403 || /api key|permission|unauthorized/i.test(msg)) {
    return createHttpError(
      403,
      'GEMINI_AUTH_ERROR',
      'Server Gemini API credentials were rejected. Check GEMINI_API_KEY in server Secrets.',
      { rawMessage: msg },
    );
  }
  if (statusNum === 504 || /timeout|timed out|deadline/i.test(msg)) {
    return createHttpError(
      504,
      'GEMINI_TIMEOUT',
      'The AI service took too long to respond. Please try again.',
      { rawMessage: msg },
    );
  }
  if (statusNum === 503 || /unavailable|overloaded|high demand/i.test(msg)) {
    return createHttpError(
      503,
      'GEMINI_UNAVAILABLE',
      'The Gemini service is temporarily unavailable. Please try again shortly.',
      { rawMessage: msg },
    );
  }
  return createHttpError(
    statusNum >= 400 && statusNum < 600 ? statusNum : 502,
    'GEMINI_REQUEST_FAILED',
    `AI request failed: ${msg}`,
  );
}

/**
 * Retries transient Gemini upstream 503/502 errors once after a short backoff
 * so brief demand spikes do not fail interactive chat or planning immediately.
 */
export async function withGeminiTransientRetry<T>(
  operation: () => Promise<T>,
  options?: { maxAttempts?: number; delayMs?: number },
): Promise<T> {
  const maxAttempts = options?.maxAttempts ?? 2;
  const delayMs = options?.delayMs ?? 750;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      const norm = normalizeGeminiError(err);
      const isTransient = norm.status === 503 || norm.status === 502;
      if (!isTransient || attempt >= maxAttempts) {
        throw norm;
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs * attempt));
    }
  }
  throw normalizeGeminiError(lastError);
}
