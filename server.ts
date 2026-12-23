import 'dotenv/config';
import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import type {
  AiChatRequest,
  AiPlanGenerateRequest,
  AiPlanReplaceMealRequest,
} from './src/domain/aiTypes.ts';
import { handleAskHaulEChat } from './server/chat/chatService.ts';
import {
  GENERATION_MODEL,
  EMBEDDING_MODEL,
  getGeminiApiKey,
  normalizeGeminiError,
} from './server/geminiClient.ts';
import {
  generateWeeklyPlanProposal,
  replaceSingleMeal,
  runPromptComparison,
} from './server/planner/plannerService.ts';
import { getCorpusSummaryByCategory } from './server/rag/vectorStore.ts';

const PORT = 3000;
const NGINX_INTERCEPTED_STATUSES = new Set([403, 502, 503, 504]);

function sendApiError(
  req: express.Request,
  res: express.Response,
  err: unknown,
  durationMs?: number,
) {
  const norm = normalizeGeminiError(err);
  const failedStep =
    norm.details && typeof (norm.details as { failedStep?: unknown }).failedStep === 'string'
      ? (norm.details as { failedStep: string }).failedStep
      : undefined;

  const isBehindProxy = Boolean(
    req.headers['x-forwarded-host'] ||
      req.headers['x-real-ip'] ||
      req.headers['x-forwarded-for'],
  );

  // Preview Nginx enables `proxy_intercept_errors on` for 403/502/503/504 and replaces the JSON body with warmup.html/forbidden.html.
  // Preserve real status for direct localhost requests while using 424 Failed Dependency behind the proxy so JSON always reaches the browser.
  const wireStatus =
    isBehindProxy && NGINX_INTERCEPTED_STATUSES.has(norm.status) ? 424 : norm.status;

  console.error(
    `[Haul-E API] ${req.method} ${req.originalUrl} -> status=${wireStatus} (upstream=${norm.status}) code=${norm.code}${
      failedStep ? ` step=${failedStep}` : ''
    }${durationMs !== undefined ? ` (${durationMs}ms)` : ''}`,
  );

  res.status(wireStatus).json({
    error: norm.message,
    code: norm.code,
    upstreamStatus: norm.status,
    failedStep,
    details: norm.details,
  });
}

export function createHaulEServerApp() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      generationModel: GENERATION_MODEL,
      embeddingModel: EMBEDDING_MODEL,
      geminiConfigured: Boolean(getGeminiApiKey()),
    });
  });

  app.get('/api/kb/corpus', (_req, res) => {
    res.json(getCorpusSummaryByCategory());
  });

  app.post('/api/ai/plan/generate', async (req, res) => {
    const startedAt = Date.now();
    try {
      const body = req.body as AiPlanGenerateRequest;
      if (!body || !body.preferences || !Array.isArray(body.preferences.mealCoverage)) {
        res.status(400).json({ error: 'Invalid planning request payload.', code: 'BAD_REQUEST' });
        return;
      }
      const proposal = await generateWeeklyPlanProposal(body);
      res.json({ proposal });
    } catch (err) {
      sendApiError(req, res, err, Date.now() - startedAt);
    }
  });

  app.post('/api/ai/plan/replace-meal', async (req, res) => {
    const startedAt = Date.now();
    try {
      const body = req.body as AiPlanReplaceMealRequest;
      if (!body || !body.preferences || !body.targetEvent) {
        res.status(400).json({ error: 'Invalid meal replacement payload.', code: 'BAD_REQUEST' });
        return;
      }
      const result = await replaceSingleMeal(body);
      res.json(result);
    } catch (err) {
      sendApiError(req, res, err, Date.now() - startedAt);
    }
  });

  app.post('/api/ai/chat', async (req, res) => {
    const startedAt = Date.now();
    try {
      const body = req.body as AiChatRequest;
      if (!body || typeof body.question !== 'string' || body.question.trim() === '') {
        res.status(400).json({ error: 'Question cannot be empty.', code: 'BAD_REQUEST' });
        return;
      }
      const turn = await handleAskHaulEChat(body);
      console.info(
        `[Haul-E API] POST /api/ai/chat -> 200 route=${turn.route} tools=${
          turn.agentActivity?.length ?? 0
        } proposals=${turn.proposals?.length ?? 0} (${Date.now() - startedAt}ms)`,
      );
      res.json({ message: turn });
    } catch (err) {
      sendApiError(req, res, err, Date.now() - startedAt);
    }
  });

  app.post('/api/ai/prompt-comparison', async (req, res) => {
    const startedAt = Date.now();
    try {
      const mode = req.body?.mode ?? 'evolution';
      if (mode !== 'evolution' && mode !== 'shots') {
        res.status(400).json({error: 'Comparison mode must be evolution or shots.'});
        return;
      }
      const comparison = await runPromptComparison(mode);
      res.json({ comparison });
    } catch (err) {
      sendApiError(req, res, err, Date.now() - startedAt);
    }
  });

  // Unknown /api/* routes (or wrong HTTP methods on /api/*) must ALWAYS return JSON, never fall through to Vite/SPA HTML
  app.use('/api', (req, res) => {
    res.status(404).json({
      error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
      code: 'API_ROUTE_NOT_FOUND',
      path: req.originalUrl,
    });
  });

  // JSON error handler for body-parser / middleware errors under /api (never Express default HTML)
  app.use(
    '/api',
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      const e = err as { type?: string; status?: number; message?: string };
      if (e?.type === 'entity.parse.failed') {
        res.status(400).json({ error: 'Invalid JSON request body.', code: 'INVALID_JSON' });
        return;
      }
      if (e?.type === 'entity.too.large') {
        res.status(413).json({
          error: 'Request payload exceeded the 5 MB limit.',
          code: 'PAYLOAD_TOO_LARGE',
        });
        return;
      }
      sendApiError(req, res, err);
    },
  );

  return app;
}

async function startServer() {
  const app = createHaulEServerApp();
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use((req, res, next) => {
      if (req.originalUrl === '/api' || req.originalUrl.startsWith('/api/')) {
        res.status(404).json({
          error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
          code: 'API_ROUTE_NOT_FOUND',
          path: req.originalUrl,
        });
        return;
      }
      vite.middlewares(req, res, next);
    });

    app.use(async (req, res, next) => {
      if (req.originalUrl === '/api' || req.originalUrl.startsWith('/api/')) {
        res.status(404).json({
          error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
          code: 'API_ROUTE_NOT_FOUND',
          path: req.originalUrl,
        });
        return;
      }
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        let template = await fs.readFile(indexPath, 'utf8');
        template = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use(async (req, res) => {
      if (req.originalUrl === '/api' || req.originalUrl.startsWith('/api/')) {
        res.status(404).json({
          error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
          code: 'API_ROUTE_NOT_FOUND',
          path: req.originalUrl,
        });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Haul-E server running at http://0.0.0.0:${PORT}`);
  });
}

// Only start listening when executed directly as entry script (not when imported in tests)
const isDirectEntry =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve('server.ts');

if (isDirectEntry) {
  startServer().catch((err) => {
    console.error('Failed to start Haul-E server:', err);
    process.exit(1);
  });
}
