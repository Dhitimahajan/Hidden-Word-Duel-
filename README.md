# Hidden Word Duel

Hidden Word Duel is a real-time, two-player word game. Both players start with a row of blank tiles and race to solve the same word as letters appear. The first to three points wins.

I built Hidden Word Duel during the **Wisflux Full-Stack Development Internship** to explore how two browsers can share a timed game. The server runs the clock, resolves simultaneous guesses and saves each match result.

## Live demo and preview

**[Play Hidden Word Duel](https://hidden-word-duel-sjyv.onrender.com)** · [Run locally](#getting-started) · [See test results](#testing-and-verification)

To try a private match, open the demo in two browser profiles or on two devices with different accounts. Select **Create room** in one, then enter the four-character code in the other and select **Join**. The first round starts automatically.

![Hidden Word Duel in play with a six-letter word, one revealed tile, a countdown and the guess form](docs/arena.png)

[Sign-up](docs/login.png) · [Private lobby](docs/lobby.png) · [Mobile gameplay](docs/mobile.png) · [Round result](docs/round.png) · [Match result](docs/final.png) · [Disconnect countdown](docs/lost.png)

## Key features

- **Player accounts** use salted scrypt password hashes and 24-hour sessions. Players can see their total wins in the lobby.
- **Matchmaking** pairs players at random through **Find a match** or by invitation through a private room code.
- **Synchronized play** gives both players the same deadline, random letter reveals and score updates. Opponents see when a guess is locked in, but the guess stays private.
- **Guess validation** rejects late, duplicate or malformed submissions and checks the player, round and guessing window.
- **Reconnection** restores the board, remaining time and locked guesses after a brief interruption.
- **Scoring and persistence.** Players see a round-by-round summary at the end of a match. PostgreSQL stores scores, rounds, guesses and each player's win count.

## Technology stack

| Layer | Technologies |
| --- | --- |
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS 4 |
| Backend | Node.js 24, NestJS 11, TypeScript |
| Real-time communication | Socket.IO 4 with WebSocket transport |
| Database and ORM | PostgreSQL, Prisma ORM 6, Prisma Migrate |
| Testing | Node.js test runner, strict assertions, Playwright and Google Chrome |
| Hosting | Render web service and Neon PostgreSQL in Singapore |

## System architecture

The browser handles input and rendering. NestJS authenticates players over HTTP and routes gameplay through a WebSocket gateway. Each match runs its own game engine.

```mermaid
flowchart LR
    UI[Next.js client] <-->|HTTP| Auth[NestJS accounts]
    UI <-->|WebSocket| GW[NestJS gateway]
    GW <--> Game[Game engine]
    Auth --> Store[Prisma]
    Game -->|Ordered writes| Store
    Store <--> DB[(PostgreSQL)]
```

## Game mechanics

1. **Guess.** Each player can submit one full word per five-second window. The server decides whether the guess arrived in time.
2. **Reveal.** If neither player solves the word, one randomly selected hidden tile opens. A fully revealed word ends the round without a point.
3. **Score.** The first correct guess earns one point. If both correct guesses reach the server in the same millisecond, the round ends in a draw with no points.
4. **Continue.** The answer stays visible for four seconds before the next round or the final result. Three points win the match.

A disconnect pauses play for up to **10 seconds per player**. If one player stays offline, the other wins by forfeit. If both remain offline past their deadlines, the server abandons the match.

## Database design

The [Prisma schema](server/prisma/schema.prisma) defines four related models.

| Model | Data and relationships |
| --- | --- |
| `Player` | A unique username, password hash and win count. A player can compete in many matches and submit many guesses. |
| `Match` | Two players, both scores, status and an optional winner. Each match contains numbered rounds. |
| `Round` | One match, the word, revealed tile positions, an optional winner and the guesses for that round. |
| `Guess` | One player and one round, with the submitted word, server timestamp, guessing window (`tick`) and correctness. |

## Project structure

```text
hidden-word-duel/
├── web/app/           Lobby and arena
├── server/
│   ├── src/
│   │   ├── main.ts    Server setup
│   │   ├── auth.ts    Sessions
│   │   ├── gateway.ts WebSocket events
│   │   ├── game.ts    Game rules
│   │   └── store.ts   Database writes
│   ├── prisma/        Schema and migrations
│   └── test/          Server tests
├── shared/duel.ts     Types and constants
├── tests/browser.cjs  Two-player test
├── docs/              Guides and previews
└── render.yaml        Hosting configuration
```

## Getting started

Use Git, Node.js 24 with npm, and a running PostgreSQL instance. The local setup was tested with PostgreSQL 17. The commands below use PowerShell.

### 1. Install dependencies

```powershell
git clone https://github.com/Dhitimahajan/Hidden-Word-Duel-.git hidden-word-duel
Set-Location hidden-word-duel
npm ci
Copy-Item server/.env.example server/.env
```

### 2. Configure the database

Create an empty local database and a role that owns it. If you use `psql`, run these commands as a database administrator. The second command prompts for the role's password.

```sql
CREATE ROLE duel LOGIN;
\password duel
CREATE DATABASE duel OWNER duel;
```

Edit `server/.env` using the [provided template](server/.env.example). Replace `YOUR_PASSWORD` with your URL-encoded password. Keep this file out of Git.

```dotenv
DATABASE_URL=postgresql://duel:YOUR_PASSWORD@localhost:5432/duel
WEB_ORIGIN=http://localhost:3000
PORT=3001
```

The frontend defaults to `http://localhost:3001`. If you change the API port, set `NEXT_PUBLIC_API_URL` in `web/.env.local` before building.

### 3. Build and run

From the repository root, apply the migrations, build both applications and start the API.

```powershell
npm run db
npm run build
npm run server
```

In a second terminal at the repository root, start Next.js.

```powershell
npm run start -w web
```

Open [the local game](http://localhost:3000). The [API health check](http://localhost:3001/health) returns `{"ok":true}` after a successful database query.

## Testing and verification

The following checks ran locally against a dedicated PostgreSQL database.

| Check | Verified result |
| --- | --- |
| Server suite | All 16 tests passed with `LIVE_TEST=1`, including simultaneous guesses, late packets, timer expiry, room isolation and disconnects. |
| Multiplayer | Two Chrome sessions completed a 3–0 private match. One rejoined after a reload. A random rematch ended in a timeout win. |
| Database | Prisma validated the schema and applied `001_init`. The browser test confirmed three completed rounds, four guesses, the final score and the winner's updated win count. |
| Production build | Both TypeScript checks passed. NestJS compiled and Next.js generated the production frontend. |

After building, run `npm test` for the 14 default tests. To include the two integration tests, start the local API, leave the matchmaking queue empty and run the following in a separate terminal.

```powershell
$env:LIVE_TEST = '1'
try { npm test } finally { Remove-Item Env:LIVE_TEST }
```

The [browser test](tests/browser.cjs) uses Google Chrome and the default local ports. It reads answers directly from the test database. Both the integration and browser tests create accounts and matches, so use a dedicated local database.

```powershell
npm install --prefix tmp playwright
node --env-file=server/.env tests/browser.cjs
```

## Deployment

The [Render configuration](render.yaml) builds a static Next.js export and runs one NestJS service. The frontend, account endpoints and WebSocket gateway share the same public origin. Render stores the Neon PostgreSQL 18 connection in `DATABASE_URL` and runs Prisma migrations at startup.

The free service can take about a minute to wake after inactivity. A restart clears sessions, active matches and pending writes. Accounts and committed results remain in Neon. The [public health check](https://hidden-word-duel-sjyv.onrender.com/health) verifies database connectivity.

## Engineering highlights

- **Server authority.** The engine masks unrevealed letters before sending state to either browser. Client timestamps cannot change a round's outcome.
- **Concurrent submissions.** The engine reserves a player's guess before database work begins. A unique constraint on `(roundId, playerId, tick)` enforces the same limit in PostgreSQL.
- **WebSocket isolation.** The gateway verifies session and room membership before accepting a guess. Only the two players in the match receive its state updates.
- **Transactional persistence.** One transaction closes the match and credits the winner. If the acknowledgement is lost, a retry detects the closed match and skips the credit.
- **Fault handling.** Failed writes retry with increasing delays capped at ten seconds. Each match has its own queue, so a retry in one room does not block another.

## Documentation and author

[Learning guide](LEARNING_GUIDE.md) · [Deployment guide](docs/DEPLOYMENT.md) · [Assignment compliance report](docs/RELEASE.md)

**Dhiti Mahajan** · [@Dhitimahajan](https://github.com/Dhitimahajan)
