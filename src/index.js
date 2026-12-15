import { McpServer } from '@modelcontextprotocol/server';
import { createMcpHandler } from 'agents/mcp/server';
import { authenticateMcp, mcpAuthConfig } from './auth.js';

const route = '/mcp';
const cacheControl = 'private, no-store';

// Use the endpoint directly when the Worker also serves non-MCP routes.
export function createMcpEndpoint({ name, version, registerTools }) {
  if (typeof name !== 'string' || !/^[A-Za-z0-9._-]+$/.test(name)) {
    throw new TypeError('Expected a server name containing letters, digits, dots, underscores or hyphens');
  }
  if (typeof version !== 'string' || !version.trim() || typeof registerTools !== 'function') {
    throw new TypeError('Expected a version string and a registerTools function');
  }

  function reply(text, status) {
    const headers = new Headers({ 'Cache-Control': cacheControl });
    if (status === 401) headers.set('WWW-Authenticate', 'Bearer realm="' + name + '"');
    return new Response(text, { status, headers });
  }

  return async function handleMcp(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname !== route) return reply('Not found', 404);
    const config = mcpAuthConfig(env);
    if (!config) return reply('Not found', 404);
    const origin = request.headers.get('Origin');
    if (origin && origin !== url.origin) return reply('Forbidden', 403);
    if (!await authenticateMcp(request, config)) return reply('Unauthorized', 401);

    // Keep server state and tool closures scoped to the authenticated request.
    const handle = createMcpHandler(async () => {
      const server = new McpServer({ name, version });
      await registerTools(server, env, ctx);
      return server;
    }, { route, corsOptions: false, allowedOriginHostnames: [url.hostname] });
    const response = await handle(request, env, ctx);
    const result = new Response(response.body, response);
    result.headers.set('Cache-Control', cacheControl);
    return result;
  };
}

export function createMcpWorker(options) {
  return { fetch: createMcpEndpoint(options) };
}
