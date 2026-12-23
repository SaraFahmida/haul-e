export interface ApiErrorPayload {
  error?: string;
  code?: string;
  upstreamStatus?: number;
  failedStep?: string;
  details?: { failedStep?: string; [key: string]: unknown };
}

export class ApiClientError extends Error {
  status: number;
  code: string;
  failedStep: string | null;
  upstreamStatus: number | null;
  contentType: string;

  constructor(
    message: string,
    options: {
      status: number;
      code: string;
      failedStep?: string | null;
      upstreamStatus?: number | null;
      contentType?: string;
    },
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = options.status;
    this.code = options.code;
    this.failedStep = options.failedStep ?? null;
    this.upstreamStatus = options.upstreamStatus ?? null;
    this.contentType = options.contentType ?? '';
  }
}

export async function fetchJsonApi<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const contentType = res.headers?.get?.('content-type') ?? '';
  const isJsonHeader = contentType.toLowerCase().includes('application/json');
  const rawText = await res.text();
  const trimmed = rawText.trim();

  let parsed: unknown = null;
  const looksLikeHtml =
    trimmed.toLowerCase().startsWith('<!doctype') ||
    trimmed.toLowerCase().startsWith('<html');

  if (isJsonHeader || (!looksLikeHtml && (trimmed.startsWith('{') || trimmed.startsWith('[')))) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new ApiClientError(
        `Invalid JSON response from ${url} (HTTP ${res.status}, Content-Type: ${
          contentType || 'none'
        }).`,
        {
          status: res.status,
          code: 'INVALID_JSON_RESPONSE',
          contentType,
        },
      );
    }
  } else {
    const htmlReason = looksLikeHtml
      ? 'received HTML instead of JSON (preview proxy warmup/502-504 page or missing API route fallback)'
      : `expected application/json but received "${contentType || 'unknown'}"`;
    throw new ApiClientError(
      `API request to ${url} failed (HTTP ${res.status}): ${htmlReason}.`,
      {
        status: res.status,
        code: looksLikeHtml ? 'NON_JSON_HTML_RESPONSE' : 'NON_JSON_RESPONSE',
        contentType,
      },
    );
  }

  if (!res.ok) {
    const errBody =
      parsed && typeof parsed === 'object' ? (parsed as ApiErrorPayload) : ({} as ApiErrorPayload);
    const failedStep = errBody.failedStep ?? errBody.details?.failedStep ?? null;
    const upstreamStatus =
      typeof errBody.upstreamStatus === 'number' ? errBody.upstreamStatus : null;
    const code = errBody.code ?? `HTTP_${res.status}`;
    const baseMsg = errBody.error ?? `Request to ${url} failed with HTTP ${res.status}.`;

    const formattedMsg =
      res.status === 404 || code === 'API_ROUTE_NOT_FOUND'
        ? `API route error (${res.status}): ${baseMsg}`
        : code === 'GEMINI_UNAVAILABLE' || upstreamStatus === 503 || res.status === 503
          ? `Gemini AI service unavailable (${upstreamStatus ?? res.status}): ${baseMsg}`
          : baseMsg;

    throw new ApiClientError(formattedMsg, {
      status: res.status,
      code,
      failedStep,
      upstreamStatus,
      contentType,
    });
  }

  return parsed as T;
}
