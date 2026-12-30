import assert from 'node:assert/strict';
import { createServer } from 'node:http';

export const token = 'local-sdk-test';

export function element(resourceId, options = {}) {
  return {
    index: 1,
    resourceId,
    className: 'button',
    elementType: 'button',
    text: resourceId,
    contentDescription: null,
    bounds: { left: 10, top: 20, right: 30, bottom: 40 },
    clickable: true,
    enabled: true,
    ...options,
  };
}

export const structured = result => ({ content: [], structuredContent: result });

export async function serveMcp(runTool) {
  const calls = [];
  const sessions = new Set();
  const events = [];
  const server = createServer(async (request, response) => {
    try {
      assert.equal(request.url, '/test/mcp');
      if (request.headers.authorization !== `Bearer ${token}`) {
        response.writeHead(401).end();
        return;
      }

      const session = request.headers['mcp-session-id'];
      if (request.method === 'DELETE') {
        events.push('delete');
        response.writeHead(sessions.delete(session) ? 204 : 404).end();
        return;
      }

      assert.equal(request.headers.accept, 'application/json');
      let raw = '';
      for await (const body of request) raw += body;
      const message = JSON.parse(raw);
      const result = { jsonrpc: '2.0', id: message.id };
      if (message.method === 'initialize') {
        events.push('initialize');
        assert.equal(message.params.protocolVersion, '2025-11-25');
        const id = `session-${events.length}`;
        sessions.add(id);
        response.setHeader('mcp-session-id', id);
        result.result = { protocolVersion: '2025-11-25' };
      } else {
        assert.ok(sessions.has(session), 'MCP session header');
        assert.equal(request.headers['mcp-protocol-version'], '2025-11-25');
        if (message.method === 'notifications/initialized') {
          events.push('initialized');
          assert.equal(message.id, undefined);
          response.writeHead(202).end();
          return;
        }
        assert.equal(message.method, 'tools/call');
        calls.push(message.params);
        const output = await runTool(message.params.name, message.params.arguments);
        if (output?.error) result.error = output.error;
        else result.result = output ?? { content: [] };
      }
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(result));
    } catch (error) {
      response.writeHead(500).end(String(error));
    }
  });
  await new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    url: `http://127.0.0.1:${server.address().port}/test`,
    calls, events, sessions,
    close: () => new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
      server.closeAllConnections();
    }),
  };
}
