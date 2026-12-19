import { invoke } from '@tauri-apps/api/core';
import {
  HttpAbortedError,
  normalizeHeaders,
  throwIfAborted,
  type HttpRequest,
  type HttpResponse,
  type HttpTransport,
} from '@poe2-pricecheck/core';

export interface TauriHttpTransportOptions {
  /** Custom User-Agent header (recommended by GGG: `OAuth <app>/<version>`) */
  userAgent?: string;
  /** Default request timeout in milliseconds (default: 15000 ms) */
  defaultTimeoutMs?: number;
}

interface RustHttpRequestPayload {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: string;
  timeoutMs: number;
}

const DEFAULT_USER_AGENT =
  'OAuth poe2-local-pricecheck/1.0.1 (contact: kariamoss@users.noreply.github.com)';
const DEFAULT_TIMEOUT_MS = 15_000;

/**
 * Tauri v2 HTTP transport backed by the Rust `http_request` command (reqwest).
 * Bypasses WebView CORS restrictions and supports custom `User-Agent` and `Cookie` headers.
 */
export class TauriHttpTransport implements HttpTransport {
  private readonly userAgent: string;
  private readonly defaultTimeoutMs: number;

  constructor(options: TauriHttpTransportOptions = {}) {
    this.userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  async request(req: HttpRequest): Promise<HttpResponse> {
    throwIfAborted(req.signal);

    const headers: Record<string, string> = {
      'user-agent': this.userAgent,
      accept: 'application/json',
      ...normalizeHeaders(req.headers),
    };

    const payload: RustHttpRequestPayload = {
      method: req.method,
      url: req.url,
      headers,
      timeoutMs: req.timeoutMs ?? this.defaultTimeoutMs,
    };
    if (req.body !== undefined) {
      payload.body = req.body;
    }

    const invokePromise = invoke<HttpResponse>('http_request', {
      request: payload,
    });

    const signal = req.signal;
    let response: HttpResponse;
    if (!signal) {
      response = await invokePromise;
    } else {
      response = await new Promise<HttpResponse>((resolve, reject) => {
        let settled = false;
        const onAbort = () => {
          if (settled) return;
          settled = true;
          reject(new HttpAbortedError());
        };
        signal.addEventListener('abort', onAbort, { once: true });
        invokePromise.then(
          (res) => {
            signal.removeEventListener('abort', onAbort);
            if (settled) return;
            settled = true;
            resolve(res);
          },
          (err) => {
            signal.removeEventListener('abort', onAbort);
            if (settled) return;
            settled = true;
            reject(err);
          },
        );
      });
    }

    return {
      status: response.status,
      headers: normalizeHeaders(response.headers),
      body: response.body,
    };
  }
}
