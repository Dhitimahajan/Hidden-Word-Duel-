# Hidden Word Duel

A two-player word game for the Wisflux full-stack assignment. Race to identify a word as its letters appear in random positions. Use **Find a match** or share a four-character private room code.

**[Play Hidden Word Duel](https://hidden-word-duel-sjyv.onrender.com)** · Open the link on two devices or in separate browser profiles. Create a different account for each player. The free server can take about a minute to wake up after inactivity.

![Hidden Word Duel sign-up](docs/login.png)

[Submission checklist and audit](docs/RELEASE.md) · [Hosting and deployment](docs/DEPLOYMENT.md)

## Architecture

```mermaid
flowchart LR
  A[Next.js / React + Tailwind] <-->|HTTP signup and login| B[NestJS accounts]
  A <-->|Socket.IO over WebSocket| C[NestJS gateway]
  B --> D[Prisma]
  C <--> E[Game per room]
  E --> F[Ordered writes]
  F --> D
  D --> G[(PostgreSQL)]
```

TypeScript runs on both sides. See [the learning guide](LEARNING_GUIDE.md) for a walkthrough. Shared contracts live in `shared/duel.ts`. Git and GitHub track development.

## Run locally

Use Node.js 24 with npm and a running PostgreSQL instance (tested with 17). To get the source in PowerShell, run

```powershell
git clone https://github.com/Dhitimahajan/Hidden-Word-Duel-.git hidden-word-duel
Set-Location hidden-word-duel
```

From the project root, install dependencies and create the local configuration.

```powershell
npm ci
Copy-Item server/.env.example server/.env
```

Skip the copy if you already have a configured file. In psql as a database administrator, create a local user and database if needed.

```sql
CREATE ROLE duel LOGIN;
\password duel
CREATE DATABASE duel OWNER duel;
```

Set `DATABASE_URL` in `server/.env` with the actual username, URL-encoded password, host, port and database. Keep credentials out of Git. The example uses port 5432. Use `WEB_ORIGIN=http://localhost:3000` and `PORT=3001` for Nest. The optional `NEXT_PUBLIC_API_URL` in `web/.env.local` defaults to http://localhost:3001 and must be set before building if you change the API port.

```powershell
npm run db
npm run build
npm run server
```

The migration creates Player, Match, Round and Guess. Two scoped npm overrides patch dependencies of Prisma configuration tooling. The build generates Prisma Client, compiles Nest and builds Next. In another terminal run `npm run start -w web` for production or `npm run web` for development. Open [localhost:3000](http://localhost:3000) in two separate browser profiles and register different names. After changing backend TypeScript, stop the API, run `npm run build -w server` and restart it.

## Rules and event contract

The assignment describes both same-tick draws and an immediate first correct win. The agreed interpretation uses the first correct server receipt, with a draw only for two correct guesses in the same server millisecond. Client timestamps cannot break ties. First to three has no normal tied finish.

Send JSON with `username` and `password` to POST `/signup` or `/login`. Supply the returned opaque token as Socket.IO `auth.token` with WebSocket transport. No polling fallback is enabled. Tokens expire 24 hours after issue, including across reconnects. A new socket replaces the previous one for the same player.

| Direction | Event | Data or effect |
| --- | --- | --- |
| Client → server | lobby | mode random, create, join (with code), or leave |
| Client → server | submitGuess | playerId, roundId, tick, guessText, timestamp in milliseconds |
| Client → server | logout | Revoke session and disconnect |
| Server → client | profile, lobby | Public player details, waiting flag, optional code, online and queued counts |
| Server → room | startRound | roundId and wordLength |
| Server → room | tickStart, tickEnd | roundId and tick. Start includes deadline and hidden indices |
| Server → room | revealTile | index and letter |
| Server → room | state | Safe snapshot with visible tiles, scores, serverNow, deadline, phase, offline and locked IDs, completed rounds |
| Server → client | feedback, problem, signedOut | Guess response, validation error or session removal |
| Server → room | roundEnd | winner or null, revealedWord, scores and reason |
| Server → room | matchEnd | winner or null and finalScores |

Each five-second tick accepts one full word per player. A missed tick opens one hidden position. A solved round gives one point. A fully exposed word or draw gives none. After four seconds the next round starts or the final result appears. A disconnect pauses play for up to ten seconds per player after detection. A lone remaining player wins the match by forfeit. If both stay offline the match is abandoned. Play again enters random matchmaking.

## Verification

Run `npm test` after building for the deterministic engine and simulated database retry tests. The two live tests are opt-in. With LIVE_TEST enabled the suite runs 16 tests, including a retry after a real PostgreSQL commit. Retry warnings from the simulated faults are expected. Start the API on a dedicated development database and leave the random queue empty. The tests create accounts and match records.

```powershell
$env:LIVE_TEST='1'
npm test
Remove-Item Env:LIVE_TEST
```

For two isolated Chrome sessions, start both applications, install Google Chrome, then run the following from the root. Playwright is used only for testing. The script writes screenshots to ignored `tmp/` and reads test answers directly from the development database.

```powershell
npm install --prefix tmp playwright
node --env-file=server/.env tests/browser.cjs
```

[Desktop arena](docs/arena.png) · [Mobile arena](docs/mobile.png) · [Lobby](docs/lobby.png) · [Round result](docs/round.png) · [Match result](docs/final.png) · [Disconnect](docs/lost.png)

## Scope and limitations

The hosted demo runs one NestJS process on Render. It serves the exported Next.js frontend, account endpoints and WebSockets over HTTPS and WSS. Sessions, active matches and pending retries live in memory. A restart requires login and cannot resume interrupted games or replay outstanding writes. Completed records persist in Neon PostgreSQL. The local setup uses a separate database. The small English dictionary is in `server/src/dictionary.ts`. Browser tests use emulated viewport sizes and local network timing. The supplied Bungee and Sora font licenses are in `web/public/fonts-license.txt`.
