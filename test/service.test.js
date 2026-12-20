import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';
import { createMcpEndpoint } from '@rmlowe/mcp-worker-kit';

const env = {
  MCP_AUTH_MODE: 'access',
  MCP_ACCESS_TEAM_DOMAIN: 'https://fixture.cloudflareaccess.com',
  MCP_ACCESS_AUD: 'fixture-audience',
  HEALTH_CLIENT_ID: 'health.access',
};
const serviceClaims = { sub: '', common_name: env.HEALTH_CLIENT_ID };
const { privateKey, publicKey } = await generateKeyPair('RS256');
const jwk = { ...await exportJWK(publicKey), kid: 'fixture', alg: 'RS256' };

function sign(claims) {
  return new SignJWT({ iss: env.MCP_ACCESS_TEAM_DOMAIN, aud: env.MCP_ACCESS_AUD, ...claims })
    .setIssuedAt().setExpirationTime('5m').setProtectedHeader({ alg: 'RS256', kid: 'fixture' }).sign(privateKey);
}

function fixture(t) {
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(String(url), env.MCP_ACCESS_TEAM_DOMAIN + '/cdn-cgi/access/certs');
    return Response.json({ keys: [jwk] });
  });
  const register = name => t.mock.fn(async (server, bindings, ctx, request) => {
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(request.url, 'http://localhost/mcp');
    server.registerTool(name, { description: name }, async () => ({
      content: [{ type: 'text', text: name }],
    }));
  });
  const options = { name: 'fixture', version: '1', registerTools: register('private_read'),
    service: { clientIdBinding: 'HEALTH_CLIENT_ID', registerTools: register('health') } };
  return options;
}

function call(handle, jwt, tool, bindings = env, headers = {}) {
  return handle(new Request('http://localhost/mcp', {
    method: 'POST',
    headers: { Host: 'localhost', 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
      ...(jwt && { 'Cf-Access-Jwt-Assertion': jwt }), ...headers },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: tool ? 'tools/call' : 'tools/list',
      params: tool ? { name: tool, arguments: {} } : {} }),
  }), bindings, { waitUntil() {} });
}

async function parse(response) {
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  const raw = await response.text();
  return JSON.parse(raw.split('\n').find(line => line.startsWith('data:'))?.slice(5) ?? raw);
}

test('service and user discovery and calls stay isolated on concurrent requests', async t => {
  const handle = createMcpEndpoint(fixture(t));
  const service = await sign(serviceClaims);
  const user = await sign({ sub: 'household' });
  await Promise.all([[service, 'health', 'private_read'], [user, 'private_read', 'health']].map(
    async ([jwt, allowed, denied]) => {
      const list = await parse(await call(handle, jwt));
      assert.deepEqual(list.result.tools.map(tool => tool.name), [allowed]);
      const success = await parse(await call(handle, jwt, allowed));
      assert.equal(success.result.content[0].text, allowed);
      const failure = await parse(await call(handle, jwt, denied));
      assert.ok(failure.error || failure.result?.isError);
    }));
});

test('service access requires explicit registration and a matching signed identity', async t => {
  const options = fixture(t);
  const handle = createMcpEndpoint(options);
  const jwt = await sign(serviceClaims);
  const normal = createMcpEndpoint({ ...options, service: undefined });
  assert.equal((await call(normal, jwt)).status, 401);
  for (const id of [undefined, '', ' ', 'other.access', ' health.access', 1]) {
    assert.equal((await call(handle, jwt, null, { ...env, HEALTH_CLIENT_ID: id })).status, 401);
  }
  for (const changes of [{ sub: 'user' }, { sub: undefined }, { common_name: undefined },
    { common_name: 'other.access' }, { aud: 'another-app' }, { iss: 'https://other.cloudflareaccess.com' }]) {
    const assertion = await sign({ ...serviceClaims, ...changes });
    assert.equal((await call(handle, assertion, 'private_read')).status, 401);
  }
  assert.equal((await call(handle, null, null, env, { 'CF-Access-Client-Id': env.HEALTH_CLIENT_ID })).status, 401);
  assert.equal((await call(handle, jwt, null, env, { Origin: 'https://other.example' })).status, 403);
  assert.equal(options.registerTools.mock.callCount(), 0);
  assert.equal(options.service.registerTools.mock.callCount(), 0);
});

test('incomplete service configuration fails at construction', t => {
  const options = fixture(t);
  for (const service of [null, {}, { clientIdBinding: 'ID' }, { ...options.service, clientIdBinding: ' ' }]) {
    assert.throws(() => createMcpEndpoint({ ...options, service }), TypeError);
  }
});

test('local bearer mode keeps the normal tools even when service support is configured', async t => {
  const options = fixture(t);
  const handle = createMcpEndpoint(options);
  const token = 'local-fixture-token-at-least-32-characters';
  const local = { ...env, MCP_AUTH_MODE: 'bearer', MCP_AUTH_TOKEN: token };
  const jwt = await sign(serviceClaims);
  assert.equal((await call(handle, jwt, null, local)).status, 401);
  const list = await parse(await call(handle, null, null, local, { Authorization: 'Bearer ' + token }));
  assert.deepEqual(list.result.tools.map(tool => tool.name), ['private_read']);
  assert.equal(options.service.registerTools.mock.callCount(), 0);
});
