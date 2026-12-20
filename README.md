# MCP Worker Kit

Share authentication and HTTP handling across stateless MCP servers on Cloudflare Workers. Each application owns its tools, permissions, bindings and deployment. This package is private to npm and has no published release.

## Standalone Worker

```js
import { createMcpWorker } from '@rmlowe/mcp-worker-kit';

export default createMcpWorker({
  name: 'example-mcp',
  version: '1.0.0',
  registerTools(server, env, ctx) {
    server.registerTool('hello', {
      description: 'Return a greeting.',
      annotations: { readOnlyHint: true, destructiveHint: false },
    }, async () => ({ content: [{ type: 'text', text: 'Hello' }] }));
  },
});
```

For a Worker with other routes, import `createMcpEndpoint` with the same options. Call the returned function as `handleMcp(request, env, ctx)` on the exact `/mcp` path. Other paths return 404. Both entry points create a fresh server per authenticated MCP request and await registration. Use a server name containing only letters, digits, dots, underscores or hyphens. It doubles as the bearer challenge realm.

## Configuration

Enable `nodejs_compat` in Wrangler. Keep the application's Access audience and secrets in its own deployment. The two supported modes match the pinned Workers.

- Set `MCP_AUTH_MODE=access` with `MCP_ACCESS_TEAM_DOMAIN` (such as `https://example.cloudflareaccess.com`, without a trailing slash) and `MCP_ACCESS_AUD`. The Worker verifies the signed Cloudflare Access assertion. A bearer token cannot substitute for it.
- For local bearer tests, set `MCP_AUTH_MODE=bearer` and supply a secret `MCP_AUTH_TOKEN` of at least 32 characters. Omitting the mode selects bearer. Set `disabled` to turn off the endpoint.

Unsupported modes and incomplete configuration return 404. With valid configuration, a mismatched Origin returns 403 before authentication. Missing or invalid credentials return 401. Responses carry `Cache-Control: private, no-store`.

## Optional service access

By default the kit denies service assertions. To allow one Cloudflare Access service identity, configure a Service Auth policy on the Access application and supply a separate registration callback. For example, Home Climate can restrict Project Health to collection health.

```js
export const handleMcp = createMcpEndpoint({
  name: 'home-climate',
  version: '1.0.0',
  registerTools: registerHouseholdTools,
  service: {
    clientIdBinding: 'MCP_PROJECT_HEALTH_CLIENT_ID',
    registerTools(server, env) {
      registerCollectionHealthTool(server, env);
    },
  },
});
```

Both callbacks receive `(server, env, ctx, request)`. Only one runs per authenticated request. The fourth argument is the original request for application code that needs it. Never log or forward the incoming `Cf-Access-Jwt-Assertion` header or other credentials. Build outbound requests with fresh headers and add only the credentials required by the destination.

In Access mode, the verified assertion must have an empty `sub` and a `common_name` exactly matching the client ID stored in the named Worker binding. A missing or invalid binding disables service access while user access continues. The client secret belongs on the calling Worker. Client ID headers alone grant no access.

User assertions require a nonblank subject and no `common_name`. Mixed claims are rejected. Local bearer mode uses the normal registration callback. Register a shared tool in both callbacks if both callers need it. A service cannot list or invoke tools registered only for users.

## Run with Node 24, npm and Git

```sh
npm ci --ignore-scripts
npm audit --audit-level=high
npm run baselines
npm test
```

Setup downloads the two public repositories at commits pinned in setup.sh and installs each lockfile separately. It leaves existing working copies alone. If a checkout differs from the expected revision, move it outside .baselines before retrying. Running tests after setup needs no credentials or external API calls.

## Coverage

The same contract runs against the two pinned Workers and a kit fixture. Additional tests check configuration and concurrent tool calls. Node runs the files in separate processes. The shared request tests cover route selection, disabled configuration, bearer credentials, origin checks, response headers, initialization and read-only discovery. The Access tests adapt the original Workers' test/access.test.js with ephemeral keys and a mocked key endpoint. They cover signed assertions, key reuse, invalid claims, rejection of fallback credentials and failure handling.

The tests exercise Worker.fetch in Node. Cloudflare edge configuration, OAuth login, workerd behaviour and live upstream calls remain outside this suite. Keep the application tests in their own repositories.
