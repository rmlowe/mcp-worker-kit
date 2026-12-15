import { test } from 'node:test';
import assert from 'node:assert/strict';

export function requestContract(worker, name, tools) {
  const token = 'offline-contract-token-at-least-32-characters';
  const env = { MCP_AUTH_MODE: 'bearer', MCP_AUTH_TOKEN: token };
  const auth = { Authorization: 'Bearer ' + token };
  const origin = 'http://localhost';
  const version = '2025-11-25';

  function send({ config = env, path = '/mcp', headers = auth, method = 'tools/list', params = {} }) {
    return worker.fetch(new Request(origin + path, {
      method: 'POST',
      headers: {
        Host: 'localhost', 'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': version,
        ...headers,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    }), config, { waitUntil(p) { return p; } });
  }

  function checkHeaders(response, status) {
    assert.equal(response.status, status);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    assert.equal(response.headers.get('WWW-Authenticate'),
      status === 401 ? 'Bearer realm="' + name + '"' : null);
  }

  for (const [label, options, status] of [
    ['unknown path', { path: '/' }, 404],
    ['disabled', { config: { ...env, MCP_AUTH_MODE: 'disabled' } }, 404],
    ['missing configuration', { config: {} }, 404],
    ['short token', { config: { MCP_AUTH_TOKEN: 'x'.repeat(31) } }, 404],
    ['missing credentials', { headers: {} }, 401],
    ['wrong token', { headers: { Authorization: 'Bearer wrong' } }, 401],
    ['wrong scheme', { headers: { Authorization: 'Basic ' + token } }, 401],
    ['foreign origin', { headers: { ...auth, Origin: 'https://example.org' } }, 403],
    ['origin before credentials', { headers: { Origin: 'https://example.org' } }, 403],
    ['missing Access assertion', { config: { MCP_AUTH_MODE: 'access',
      MCP_ACCESS_TEAM_DOMAIN: 'https://fixture.cloudflareaccess.com', MCP_ACCESS_AUD: 'fixture' } }, 401],
  ]) {
    test(label, async t => {
      const fetch = t.mock.method(globalThis, 'fetch', async () => Response.error());
      const response = await send(options);
      checkHeaders(response, status);
      assert.equal(await response.text(), { 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not found' }[status]);
      assert.equal(fetch.mock.callCount(), 0);
    });
  }

  async function rpc(options) {
    const response = await send(options);
    checkHeaders(response, 200);
    const raw = await response.text();
    const data = raw.split('\n').find(line => line.startsWith('data:'));
    const message = JSON.parse(data ? data.slice(5) : raw);
    assert.equal(message.id, 1);
    assert.equal(message.jsonrpc, '2.0');
    assert.ok(message.result);
    return message.result;
  }

  test('initialize without Origin and discover tools with matching Origin', async t => {
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.error());
    const init = await rpc({ method: 'initialize', params: {
      protocolVersion: version, capabilities: {}, clientInfo: { name: 'contract', version: '1' },
    } });
    assert.equal(init.serverInfo.name, name);
    const list = await rpc({ headers: { ...auth, Origin: origin } });
    assert.deepEqual(list.tools.map(tool => tool.name).sort(), [...tools].sort());
    for (const tool of list.tools) {
      assert.equal(tool.annotations.readOnlyHint, true);
      assert.equal(tool.annotations.destructiveHint, false);
    }
    assert.equal(fetch.mock.callCount(), 0);
  });
}
