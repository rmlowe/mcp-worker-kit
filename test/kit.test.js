import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMcpEndpoint, createMcpWorker } from '@rmlowe/mcp-worker-kit';
import { checkWorker } from './contract.js';

const options = {
  name: 'fixture-mcp',
  version: '1.0.0',
  async registerTools(server, env, ctx) {
    await new Promise(resolve => setImmediate(resolve));
    server.registerTool('read_fixture', {
      description: 'Return a request-specific test value.',
      annotations: { readOnlyHint: true, destructiveHint: false },
    }, async () => ({
      content: [{ type: 'text', text: env.value + '/' + ctx.value }],
    }));
  },
};

await checkWorker(createMcpWorker(options), options.name, ['read_fixture'],
  { name: 'read_fixture', arguments: {} });

test('invalid registration options fail at construction', () => {
  for (const override of [{ name: 'bad"realm' }, { version: '' }, { registerTools: null }]) {
    assert.throws(() => createMcpEndpoint({ ...options, ...override }), TypeError);
  }
});

test('endpoint registers tools only after authentication and isolates concurrent calls', async t => {
  const registerTools = t.mock.fn(options.registerTools);
  const handle = createMcpEndpoint({ ...options, registerTools });
  const token = 'fixture-only-token-at-least-32-characters';
  function call(value, credential) {
    const request = new Request('http://localhost/mcp', {
      method: 'POST',
      headers: {
        Host: 'localhost', Authorization: 'Bearer ' + credential,
        'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-11-25',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call',
        params: { name: 'read_fixture', arguments: {} } }),
    });
    return handle(request, { MCP_AUTH_TOKEN: token, value }, { waitUntil() {}, value: value + '-ctx' });
  }
  assert.equal((await call('denied', 'wrong')).status, 401);
  assert.equal(registerTools.mock.callCount(), 0);
  await Promise.all(['first', 'second'].map(async value => {
    const response = await call(value, token);
    assert.equal(response.status, 200);
    const raw = await response.text();
    const data = raw.split('\n').find(line => line.startsWith('data:'));
    const { result } = JSON.parse(data ? data.slice(5) : raw);
    assert.deepEqual(result.content, [{ type: 'text', text: value + '/' + value + '-ctx' }]);
  }));
  assert.equal(registerTools.mock.callCount(), 2);
});
