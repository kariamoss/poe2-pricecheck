export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'HEAD';

/**
 * Minimal pure abort signal interface compatible with DOM and Node `AbortSignal`
 * without requiring DOM or `@types/node` libs (`tsconfig.pure.json`).
 */
export interface HttpAbortSignal {
  readonly aborted: boolean;
  readonly reason?: unknown;
  addEventListener(type: 'abort', listener: () => void, options?: { once?: boolean }): void;
  removeEventListener(type: 'abort', listener: () => void): void;
}

export class HttpAbortedError extends Error {
  readonly isAbort = true;

  constructor(message = 'Request aborted') {
    super(message);
    this.name = 'HttpAbortedError';
  }
}

export function isAbortError(err: unknown): boolean {
  if (err instanceof HttpAbortedError) {
    return true;
  }
  if (typeof err === 'object' && err !== null) {
    const obj = err as { name?: unknown; isAbort?: unknown };
    if (obj.isAbort === true || obj.name === 'AbortError' || obj.name === 'HttpAbortedError') {
      return true;
    }
  }
  return false;
}

export function throwIfAborted(signal?: HttpAbortSignal): void {
  if (signal?.aborted) {
    const reason = signal.reason;
    if (reason instanceof HttpAbortedError) {
      throw reason;
    }
    throw new HttpAbortedError(
      typeof reason === 'string' && reason.trim().length > 0 ? reason : 'Request aborted',
    );
  }
}

export interface HttpRequest {
  method: HttpMethod;
  url: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  signal?: HttpAbortSignal;
  /** When `true`, `RateLimitGuard.wrapTransport` never auto-retries an HTTP 429 response. */
  skip429Retry?: boolean;
}

export interface HttpResponse {
  status: number;
  /** Header names normalized to lowercase */
  headers: Record<string, string>;
  body: string;
}

export interface HttpTransport {
  request(req: HttpRequest): Promise<HttpResponse>;
}

/**
 * Normalize a headers map so all header names are lowercase.
 */
export function normalizeHeaders(
  headers: Record<string, string> | undefined,
): Record<string, string> {
  if (!headers) {
    return {};
  }
  const normalized: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    normalized[key.toLowerCase()] = value;
  }
  return normalized;
}
