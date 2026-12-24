# Hidden Word Duel

**[Play the live demo](https://hidden-word-duel-sjyv.onrender.com)** · [Run locally](#run-locally) · [Architecture](#architecture) · [Testing](#testing) · [Assignment review](docs/RELEASE.md)

Hidden Word Duel is a real-time word game for two players. Each player gets one guess every five seconds. If neither solves the word, the server reveals a random letter on both boards. **The first player to win three rounds wins the match.**

Built for the Wisflux full-stack internship assignment with Next.js, NestJS, Socket.IO, Prisma and PostgreSQL.

![A six-letter round in Hidden Word Duel with one letter revealed, five seconds on the clock and both players tied at zero](docs/arena.png)

[Sign-up](docs/login.png) · [Lobby](docs/lobby.png) · [Mobile view](docs/mobile.png) · [Round result](docs/round.png) · [Match result](docs/final.png) · [Reconnection](docs/lost.png)

## Try a private match

1. Open the [live demo](https://hidden-word-duel-sjyv.onrender.com) on two devices or in two separate browser profiles. Sign in with a different account in each.
2. **Player 1** selects **Create room** and shares the four-character code.
3. **Player 2** enters the code under **Join with a room code** and selects **Join**. The first round starts automatically.

For random matchmaking, both players can select **Find a match** instead.

> The free Render service sleeps after inactivity. Allow up to a minute for the first page load. The demo uses a separate database, so local accounts do not carry over.

## Game rules

| Situation | Result |
| --- | --- |
| A five-second turn begins | Each player can lock in one full-word guess. Both players see the same countdown. |
| Neither player solves the word | One randomly selected hidden tile opens. If that was the last tile, the round ends without a point. |
| A player guesses correctly | The first correct guess received by the server earns one point. |
| Both guesses are correct in the same server millisecond | The round is a draw. Neither player scores. |
| A round ends | Both players see the answer and scores for four seconds. The next round starts unless a player has reached three points. |
| A player disconnects | Play pauses for up to ten seconds. Returning in time restores the board, remaining time and locked guesses. |
| A player stays offline | The remaining player wins by forfeit. If both players stay offline past their respective deadlines, the match is abandoned. |

## Architecture

The NestJS server owns the clock, hidden word and scores. Each browser renders the state for its room. Players can see when their opponent locks in a guess, but the server keeps the guess private.

```mermaid
flowchart LR
    UI[Next.js client] <-->|HTTP| Auth[NestJS accounts]
    UI <-->|Socket.IO over WebSocket| Gateway[NestJS gateway]
    Gateway <--> Game[Game per room]
    Auth --> Store[Prisma]
    Game -->|Ordered writes| Store
    Store --> DB[(PostgreSQL)]
```

| Component | Implementation |
| --- | --- |
| [Frontend](web/app) | Next.js 16, React 19, Tailwind CSS 4 and TypeScript render the lobby, arena and results. |
| [Authentication](server/src/auth.ts) | NestJS hashes passwords with salted scrypt, limits login attempts and issues 24-hour session tokens. |
| [WebSocket gateway](server/src/gateway.ts) | Socket.IO authenticates connections, pairs players and routes game events to the correct room. |
| [Game engine](server/src/game.ts) | TypeScript handles deadlines, tile reveals, guess validation, scoring and reconnects. |
| [Storage](server/src/store.ts) | Prisma writes players, matches, rounds and guesses to [PostgreSQL](server/prisma/schema.prisma). |
| [Shared types](shared/duel.ts) | The client and server share TypeScript definitions for submissions, lobby updates and game state. |

### How the server handles close guesses

The server checks the player, round, turn and deadline before accepting a guess. It reserves the player's slot before starting any database work. A unique constraint on `(roundId, playerId, tick)` enforces the same rule in PostgreSQL.

The server uses its own receipt time to decide which guess arrived first. Two correct guesses one millisecond apart produce a winner, even if both browsers display the same countdown. Changing the client timestamp cannot change the outcome.

<details>
<summary><strong>HTTP and WebSocket reference</strong></summary>

Send `username` and `password` as JSON to `POST /signup` or `POST /login`. Pass the returned token as `auth.token` when connecting with Socket.IO using `transports: ["websocket"]`. A new connection replaces the player's previous socket. Reconnecting does not extend the session.

`GET /health` runs a database query and returns `{"ok":true}` on success.

| Direction | Event | Purpose |
| --- | --- | --- |
| Client → server | `lobby` | Select `random`, `create`, `join` with a code, or `leave`. |
| Client → server | `submitGuess` | Send `playerId`, `roundId`, `tick`, `guessText` and `timestamp` in milliseconds. |
| Client → server | `logout` | Revoke the session and disconnect. |
| Server → player | `profile`, `lobby` | Update player details, queue status, room code and player counts. |
| Server → room | `startRound` | Announce the round ID and word length. |
| Server → room | `tickStart`, `tickEnd` | Mark turn boundaries. The start event includes the deadline and hidden tile positions. |
| Server → room | `revealTile` | Reveal one letter and its position. |
| Server → room | `state` | Synchronize visible tiles, scores, timing, player status and completed rounds. |
| Server → player | `feedback`, `problem`, `signedOut` | Report a guess result, validation error or session removal. |
| Server → room | `roundEnd`, `matchEnd` | Announce the round answer and result, then the final scores when the match ends. |

</details>

## Run locally

Use **Node.js 24**, **npm**, **Git** and a running **PostgreSQL** instance. The local setup was tested with PostgreSQL 17. The commands below use PowerShell.

### 1. Install dependencies

```powershell
git clone https://github.com/Dhitimahajan/Hidden-Word-Duel-.git hidden-word-duel
Set-Location hidden-word-duel
npm ci
if (-not (Test-Path server/.env)) { Copy-Item server/.env.example server/.env }
```

### 2. Configure PostgreSQL

To create a dedicated local database, run the following in `psql` as a database administrator. The `\password` command prompts for a password.

```sql
CREATE ROLE duel LOGIN;
\password duel
CREATE DATABASE duel OWNER duel;
```

Update `server/.env` with your local connection details. The [example file](server/.env.example) uses these defaults.

| Variable | Local value |
| --- | --- |
| `DATABASE_URL` | `postgresql://duel:YOUR_PASSWORD@localhost:5432/duel` |
| `WEB_ORIGIN` | `http://localhost:3000` |
| `PORT` | `3001` |

Replace `YOUR_PASSWORD` with the URL-encoded password. Keep database credentials in `server/.env` and out of Git. If you change the API port, set `NEXT_PUBLIC_API_URL` in `web/.env.local` before building.

### 3. Start both applications

In the first terminal, run the migrations, generate Prisma Client, build both applications and start NestJS.

```powershell
npm run db
npm run build
npm run server
```

In a second terminal, start Next.js from the repository root.

```powershell
npm run start -w web
```

Open [the game](http://localhost:3000) and check [the API health endpoint](http://localhost:3001/health). For frontend development, use `npm run web` in place of the production start command. After editing backend TypeScript, rebuild with `npm run build -w server` and restart the API.

## Testing

After building, run the local tests for game timing, simultaneous guesses, session expiry, disconnects and database retries.

```powershell
npm test
```

<details>
<summary><strong>Run all 16 server tests and the two-player browser test</strong></summary>

Use a dedicated local database. These tests create accounts and match records. Keep the random matchmaking queue empty and leave the local API running.

```powershell
$env:LIVE_TEST = '1'
try { npm test } finally { Remove-Item Env:LIVE_TEST }
```

The two additional integration tests exercise HTTP authentication, WebSocket room isolation, deadlines and PostgreSQL writes. The retry tests intentionally simulate failures and may print warnings.

For the browser test, start both applications on their default ports and install Google Chrome. From the repository root, run

```powershell
npm install --prefix tmp playwright
node --env-file=server/.env tests/browser.cjs
```

[The Playwright test](tests/browser.cjs) uses two isolated Chrome sessions to join a private room, reconnect, complete a match and check saved results. It reads answers directly from the local test database and writes screenshots to `tmp/`.

</details>

## Deployment

The [live demo](https://hidden-word-duel-sjyv.onrender.com) runs on a single free Render web service in Singapore. NestJS serves the exported Next.js frontend, account endpoints and WebSockets on one HTTPS origin. Prisma applies migrations to Neon PostgreSQL 18 when the service starts.

Accounts and saved results persist in PostgreSQL. Active rooms, sessions and pending writes live in memory. A server restart ends active games and requires players to sign in again.

[Deployment guide](docs/DEPLOYMENT.md) · [Render configuration](render.yaml) · [Learning guide](LEARNING_GUIDE.md) · [Submission checklist and test coverage](docs/RELEASE.md) · [Font licenses](web/public/fonts-license.txt)
