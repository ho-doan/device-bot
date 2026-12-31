import type { ConnectOptions } from './types.js';

export interface ToolResult<T = unknown> {
  content: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; data: string; mimeType: string }
  >;
  structuredContent?: T;
  isError?: boolean;
}

export class DeviceBotError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'DeviceBotError';
  }
}

export class DeviceBotToolError extends DeviceBotError {
  constructor(readonly tool: string, readonly detail: string) {
    super(`${tool}: ${detail}`);
    this.name = 'DeviceBotToolError';
  }
}

export class DeviceBotRequestTimeoutError extends DeviceBotError {
  constructor(operation: string, options: ErrorOptions) {
    super(`${operation}: request timed out`, options);
    this.name = 'DeviceBotRequestTimeoutError';
  }
}

interface RpcResponse<T> {
  jsonrpc: '2.0';
  id: number;
  result?: T;
  error?: { code: number; message: string };
}

/** The JSON response mode of Device Bot's Streamable HTTP endpoint. */
export class HttpSession {
  readonly #endpoint: URL;
  readonly #headers = new Headers({ accept: 'application/json', 'content-type': 'application/json' });
  readonly #requestTimeout: number;
  #sequence = 0;
  #closed = false;
  #closing?: Promise<void>;

  private constructor(options: ConnectOptions) {
    this.#endpoint = new URL(options.url ?? process.env.DEVICE_BOT_URL ?? 'http://127.0.0.1:3337');
    if (!['http:', 'https:'].includes(this.#endpoint.protocol)) {
      throw new TypeError('Device Bot requires an HTTP or HTTPS URL');
    }
    const path = this.#endpoint.pathname.replace(/\/+$/, '');
    this.#endpoint.pathname = path.endsWith('/mcp') ? path : path + '/mcp';
    const token = options.token ?? process.env.DEVICE_BOT_AUTH;
    if (token) this.#headers.set('authorization', 'Bearer ' + token);
    this.#requestTimeout = options.requestTimeout ?? 60_000;
    if (!Number.isInteger(this.#requestTimeout) || this.#requestTimeout < 1 ||
        this.#requestTimeout > 2_147_483_647) {
      throw new RangeError('requestTimeout must be an integer from 1 to 2147483647 milliseconds');
    }
  }

  static async connect(options: ConnectOptions): Promise<HttpSession> {
    const session = new HttpSession(options);
    try {
      const { result, response } = await session.#rpc<{ protocolVersion: string }>('initialize', {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: '@device-bot/sdk', version: '0.1.2' },
      });
      const id = response.headers.get('mcp-session-id');
      if (!id) throw new DeviceBotError('Device Bot did not return an MCP session ID');
      session.#headers.set('mcp-session-id', id);
      if (!result.protocolVersion) {
        throw new DeviceBotError('Device Bot did not return an MCP protocol version');
      }
      session.#headers.set('mcp-protocol-version', result.protocolVersion);
      await session.#request('notifications/initialized', {
        method: 'POST',
        body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
      });
      return session;
    } catch (error) {
      await session.close().catch(() => {});
      throw error;
    }
  }

  async tool<T>(name: string, args: Record<string, unknown>, timeout?: number): Promise<ToolResult<T>> {
    if (this.#closed) throw new DeviceBotError('Device Bot session is closed');
    const { result } = await this.#rpc<ToolResult<T>>('tools/call', { name, arguments: args }, timeout, name);
    if (!result || !Array.isArray(result.content)) {
      throw new DeviceBotError(`${name}: invalid tool result`);
    }
    if (result.isError) {
      const detail = result.content.flatMap(item => item.type === 'text' ? [item.text] : []).join('\n');
      throw new DeviceBotToolError(name, detail || 'tool execution failed');
    }
    return result;
  }

  close(): Promise<void> {
    this.#closed = true;
    if (!this.#closing && this.#headers.has('mcp-session-id')) {
      this.#closing = this.#request('close session', { method: 'DELETE' }, undefined, true)
        .then(() => undefined);
    }
    return this.#closing ?? Promise.resolve();
  }

  async #rpc<T>(
    method: string, params: Record<string, unknown>, timeout?: number, operation = method,
  ): Promise<{ result: T; response: Response }> {
    const id = ++this.#sequence;
    const response = await this.#request(operation, {
      method: 'POST',
      body: JSON.stringify({ jsonrpc: '2.0', method, id, params }),
    }, timeout);
    const body = await response.json().catch((cause: unknown) => {
      throw new DeviceBotError(`${operation}: could not read the MCP JSON response`, { cause });
    }) as RpcResponse<T> | null;
    if (body?.jsonrpc !== '2.0' || body.id !== id) {
      throw new DeviceBotError(`${operation}: invalid MCP response`);
    }
    if (body.error) {
      throw new DeviceBotError(`${operation}: MCP error ${body.error.code}: ${body.error.message}`);
    }
    if (body.result === undefined) throw new DeviceBotError(`${operation}: missing MCP result`);
    return { result: body.result, response };
  }

  async #request(
    operation: string, init: RequestInit, timeout = this.#requestTimeout, allowMissing = false,
  ): Promise<Response> {
    const signal = AbortSignal.timeout(Math.min(this.#requestTimeout, timeout));
    const response = await fetch(this.#endpoint, {
      ...init,
      headers: this.#headers,
      redirect: 'error',
      signal,
    }).catch((cause: unknown) => {
      if (signal.aborted) throw new DeviceBotRequestTimeoutError(operation, { cause });
      throw new DeviceBotError(`${operation}: could not reach the Device Bot server`, { cause });
    });
    if (!response.ok && !(allowMissing && response.status === 404)) {
      await response.body?.cancel();
      const hint = response.status === 401 ? ' (check DEVICE_BOT_AUTH)' : '';
      throw new DeviceBotError(`${operation}: Device Bot returned HTTP ${response.status}${hint}`);
    }
    return response;
  }
}
