# Hidden Word Duel hosting

## Approved demo configuration

The [live demo](https://hidden-word-duel-sjyv.onrender.com) uses a free Render web service in Singapore and a separate free Neon PostgreSQL 18 database in Singapore. The [Render Blueprint](../render.yaml) defines only the application. It does not create a Render database or include any credentials.

1. Create an empty Neon PostgreSQL project in Singapore. Use its direct SSL connection string as the secret `DATABASE_URL` in Render. Keep local accounts and game records on the development machine.
2. In Render, create a Blueprint from the public GitHub repository on `main`. Review the free plan and supply the secret when prompted. If the initial sync starts without it, add `DATABASE_URL` in the web service's Environment tab and choose **Save, rebuild, and deploy**. No additional domain is required. Automatic deploys are off to avoid restarting matches after every push.
3. Render builds the Next.js static export and the NestJS server with Node 24. Nest serves the exported files, authentication and WebSocket traffic on the same HTTPS origin. The start command applies the Prisma migrations. Only the hosted build uses `DUEL_COMBINED=1`. The existing two-process local workflow is unchanged.
4. Check [the health endpoint](https://hidden-word-duel-sjyv.onrender.com/health) for a successful database query. For a two-player demo, verify login, private room pairing, a complete match and reconnect in two browsers. Keep the database connection string out of client code and logs.

[Free Render services](https://render.com/docs/free) can sleep after 15 idle minutes. The first request may take about a minute. A restart drops active rooms and in-memory sessions. Completed records live in Neon. Use a single instance and monitor both free quotas. For updates, finish active matches before triggering a manual deploy.

## Optional always-on configuration for future use

The following alternative requires separate approval and is outside the free demo.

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
