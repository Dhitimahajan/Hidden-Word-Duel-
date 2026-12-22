# Proposed hosting configuration

**Awaiting approval. No deployment has been performed.** Confirm provider, region, monthly budget, domain, backup retention and permission to create resources before provisioning.

## Recommended topology for a two-player demo

Use one always-on Linux VM with Node 24, two supervised unprivileged processes and an HTTPS reverse proxy. Place managed PostgreSQL 17 in the same region on a private network. Start with one NestJS instance because rooms, sessions and retries are local to that process. Disable automatic sleep and horizontal scaling. Limit external access to HTTPS, HTTP redirection and restricted administrator access.

| Route or setting | Proposed value |
| --- | --- |
| Public origin | https://duel.example.org as a placeholder |
| Next.js | Loopback port 3000, all ordinary web paths |
| NestJS | Loopback port 3001, exact /signup and /login paths plus /socket.io/ |
| NEXT_PUBLIC_API_URL | Public HTTPS origin at frontend build time, without trailing slash |
| WEB_ORIGIN | Identical exact origin in NestJS |
| PORT | 3001 for NestJS only |
| DATABASE_URL | Server-only secret supplied at runtime, private endpoint, encrypted connection with certificate validation |

Use [Next.js self-hosting guidance](https://nextjs.org/docs/app/guides/self-hosting) and [Socket.IO reverse proxy settings](https://socket.io/docs/v4/reverse-proxy/). Forward HTTP/1.1 WebSocket upgrades and the original Origin header, allow a 60-second idle timeout, and disable caching for auth and socket traffic. Keep request bodies, tokens, guesses and URLs containing credentials out of logs.

**Proxy prerequisite.** The current auth limiter uses the connection IP. Behind a local proxy all clients could share one 30-request-per-minute quota. Before public release, configure trusted loopback forwarding in Nest, have the proxy overwrite incoming client-IP headers and verify separate client quotas in staging. Do not trust arbitrary forwarded headers.

## Rollout after approval

1. Use a separate staging database. Require backups and a restore drill before the first production migration. Use separate database roles for migration and runtime, with runtime access limited to application data. Verify Prisma connects with a valid certificate and rejects an invalid one.
2. Check out the reviewed commit and run `npm ci` and `npm run build` in a clean build environment. Give migrations a short-lived database credential. Run `npm run db` once from the release directory before starting the new backend. Never copy the local .env, tmp database, logs or test accounts.
3. Inject runtime secrets with the process manager. From the repository root start Nest with `node server/dist/server/src/main.js` and Next with `npm run start -w web -- -H 127.0.0.1 -p 3000`. The local npm server shortcut expects a file, so use the direct Node entry point with injected variables on the VM.
4. Verify HTTPS, WSS upgrades, invalid-origin rejection, authentication, two independent rooms, reload, timeout and persisted scores in staging. The supplied automation targets localhost. Use a staging-specific harness or manual browser checks. Never run account-creating tests against production.
5. Monitor process restarts, memory, authentication limits, socket disconnect rates, retry warnings and database health. Stop new matches and wait for active games and pending writes to finish before a release. Current code has no automated drain or crash recovery. Schedule a quiet maintenance window and verify no pending writes before stopping.
6. Keep the previous build and a database backup. For a compatible schema, route back to the previous processes and repeat smoke checks. If data recovery is necessary, isolate writes and validate a separate restored database before switching connections. Restarting Nest ends in-memory sessions and matches.
