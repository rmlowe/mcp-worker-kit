# MCP Worker Kit

Phase 1 records how the existing TfL and Last.fm Workers handle MCP requests. This repository currently contains tests only. No Worker is deployed and no npm package is published.

## Run with Node 24, npm and Git

```sh
npm ci --ignore-scripts
npm run baselines
npm test
```

Setup downloads the two public repositories at commits pinned in setup.sh and installs each lockfile separately. It leaves existing working copies alone. If a checkout differs from the expected revision, move it outside .baselines before retrying. Running tests after setup needs no credentials or external API calls.

## Coverage

Each test entry point imports one real Worker and supplies its name, expected tools and a representative call. Node runs the files in separate processes. The shared request tests cover route selection, disabled configuration, bearer credentials, origin checks, response headers, initialization and read-only discovery. The Access tests adapt the original Workers' test/access.test.js with ephemeral keys and a mocked key endpoint. They cover signed assertions, key reuse, invalid claims, rejection of fallback credentials and failure handling.

The tests exercise Worker.fetch in Node. Cloudflare edge configuration, OAuth login, workerd behaviour and live upstream calls remain outside this suite. Keep the application tests in their own repositories.

## Next step

Run the same checkWorker suite against the extracted handler with a minimal server. Keep both original baselines pinned while comparing behaviour. Preserve the per-application realm, tool registration and permissions.
