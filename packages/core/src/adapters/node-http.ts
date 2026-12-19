import {
  HttpAbortedError,
  normalizeHeaders,
  throwIfAborted,
  type HttpRequest,
  type HttpResponse,
  type HttpTransport,
} from '../net/http-transport.js';

export interface NodeHttpTransportOptions {
  /** Custom User-Agent header (recommended by GGG: `OAuth <app>/<version>`) */
  userAgent?: string;
  /** Default request timeout in milliseconds (default: 15000 ms) */
  defaultTimeoutMs?: number;
  /** Optional custom fetch implementation for testing */
  fetchImpl?: typeof fetch;
}

const DEFAULT_USER_AGENT =
  'OAuth poe2-local-pricecheck/1.0.1 (contact: kariamoss@users.noreply.github.com)';
const DEFAULT_TIMEOUT_MS = 15_000;

/**
 * Node.js HTTP transport built on native `fetch` (Node 18+/22+) with configurable User-Agent
 * and AbortController timeout support.
 */
export class NodeHttpTransport implements HttpTransport {
  private readonly userAgent: string;
  private readonly defaultTimeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: NodeHttpTransportOptions = {}) {
    this.userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
  }

  async request(req: HttpRequest): Promise<HttpResponse> {
    throwIfAborted(req.signal);

    const timeoutMs = req.timeoutMs ?? this.defaultTimeoutMs;
    const controller = new AbortController();
    let abortedByCaller = false;
    const onExternalAbort = () => {
      abortedByCaller = true;
      controller.abort();
    };
    req.signal?.addEventListener('abort', onExternalAbort, { once: true });

    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const headers: Record<string, string> = {
      'user-agent': this.userAgent,
      accept: 'application/json',
      ...normalizeHeaders(req.headers),
    };

    try {
      const init: RequestInit = {
        method: req.method,
        headers,
        signal: controller.signal,
      };
      if (req.body !== undefined) {
        init.body = req.body;
      }

      const res = await this.fetchImpl(req.url, init);
      const body = await res.text();
      if (abortedByCaller || req.signal?.aborted) {
        throw new HttpAbortedError();
      }
      const responseHeaders: Record<string, string> = {};
      res.headers.forEach((value, key) => {
        responseHeaders[key.toLowerCase()] = value;
      });

      return {
        status: res.status,
        headers: responseHeaders,
        body,
      };
    } catch (err) {
      if (abortedByCaller || req.signal?.aborted) {
        throw new HttpAbortedError();
      }
      throw err;
    } finally {
      clearTimeout(timer);
      req.signal?.removeEventListener('abort', onExternalAbort);
    }
  }
}
