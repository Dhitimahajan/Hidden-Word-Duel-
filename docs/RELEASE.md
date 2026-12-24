# Wisflux submission checklist

- [x] Compare all six assignment pages with implementation and tests.
- [x] Keep the approved interface and technology stack. Record the draw interpretation below.
- [x] Clean install, Prisma validation and migration status, both TypeScript checks and production builds.
- [x] Run the 16-test suite with LIVE_TEST enabled and a separate two-session Chrome match.
- [x] Check tracked files, history, browser bundle, WebSocket responses and npm advisories.
- [x] Verify public access to [the submission repository](https://github.com/Dhitimahajan/Hidden-Word-Duel-). An anonymous clone of `main` matched the audited source at `b06e867`.

## Hosted demo

The [public game](https://hidden-word-duel-sjyv.onrender.com) runs application commit `cbfab6d` on [Render and Neon](DEPLOYMENT.md). Render reported the deploy live after Prisma applied `001_init`. The public health check queried PostgreSQL successfully. Chrome displayed the game and switched between sign-up and login. The home page and all seven referenced JavaScript files loaded over HTTPS.

Malformed login data returned HTTP 400 and an unknown account returned 401. A same-origin WebSocket connection reached the authentication check and rejected an invalid token. An unapproved origin was rejected during the handshake. No test accounts were created on the public service. Successful login, a complete match, reconnect and saved results were tested locally only.

## Requirement review

Paths in this table are relative to the repository root. The stack and architecture were checked by code inspection. The tests exercise behavior on a local Windows machine with Node 24, Chrome and PostgreSQL 17.

| PDF | Requirement | Implementation and evidence |
| --- | --- | --- |
| 1, 3 | Git, GitHub, regular commits, critical comments, modular structure | Review the main branch history. The gateway, game, dictionary, auth and persistence are separate. Comments explain room ownership, timing, scoring and retries. |
| 3 | Required stack | Workspace manifests, web/app, server/src/main.ts and gateway.ts use Next.js, React, Tailwind, NestJS Gateway and Socket.IO with WebSocket-only transport. Prisma uses PostgreSQL. |
| 1–3 | Exactly two players, join, leave, automatic start | DuelGateway.lobby assigns authenticated sockets to a server-created UUID room. The live test uses two concurrent rooms. Chrome covers code-based pairing and random replay. |
| 1–2 | Random dictionary word, visible length, hidden letters | dictionary.ts excludes the last word. Game.start sends only roundId and wordLength. Game.view masks unrevealed indices. The live test checks the initial packet and hidden tiles. |
| 2–3, 6 | Five-second timing, synchronization, drift and expiry | Gateway interval checks absolute deadlines and publishes snapshots every second. Game.begin and advance emit tickStart with hidden indices, tickEnd and revealTile. Tests compare both clients and delayed callbacks. |
| 2–3, 5–6 | Full-word guess, playerId, roundId, guessText and timestamp, ordering and duplicates | The shared contract also requires tick to reject delayed packets. Game.submit checks identity, phase, server time, round, tick, length and slot. Server receipt time orders guesses. A unique database key backs the in-memory lock. |
| 1–3, 5 | Correct guess, tie and immediate round end | The approved rule resolves conflicting text. Page 1 says same-tick draw, pages 2–3 award the first correct answer, and page 5 specifies same-millisecond draws. Two correct receipts in the same server millisecond draw. A later correct guess in that tick loses. The next scheduler pass finalizes a lone hit. Both arrival orders and expiry boundaries are tested. |
| 1–3, 6 | Reveal one random position, repeated letters, no winner when fully revealed | Game.advance samples only false mask entries. Tests exhaust APPLE and check one reveal per missed tick, no extra reveal on a hit and zero points when exhausted. |
| 2–5 | Score, roundEnd, next word, matchEnd, saved results | Game uses scores[0] and scores[1], roundNumber, currentWord and revealedTiles. Four seconds separate rounds. First to three precludes a normal match draw. Chrome verified 3–0, three ended rounds, four guesses, the reveal mask and totalWins. |
| 4–6 | Disconnect, grace, recovery and timeout | A ten-second window per player freezes the tick. Reconnecting restores the mask and locks. A sole remaining player wins the match. Both staying offline abandons it. Chrome verified a timeout at 0–0 and a second win credit. |
| 4–6 | Player, Match, Round, Guess schema and database resilience | server/prisma/schema.prisma and 001_init include UUIDs, relations, timestamps, scores, nullable winners, Boolean arrays and guess correctness. Store.record queues writes in order and retries. The transaction conditionally closes an ongoing match. A simulated lost response after a real commit produced one credit. |

## Security and verification boundaries

- Authentication uses salted scrypt, constant-time key comparison and 24-hour random session tokens. The gateway checks origin for browser connections, verifies the token, limits events and packet size, and checks socket ownership and membership. Tests include forged identity, invalid and revoked tokens, malformed input, idle expiry and cross-room guesses.
- Active answers exist in server memory and the database. The browser test uses a separate Prisma client to obtain test answers. Opponents receive lock status only. A pattern scan found no database URL, password hash field or dictionary fragment in browser JavaScript, and no matching credentials in tracked history. Pattern checks cannot prove the absence of every possible secret.
- Both npm audits reported zero advisories after scoped overrides for deepmerge-ts and effect under @prisma/config. Recheck those pins on any Prisma upgrade.
- Exact millisecond races, prolonged timer delay, dual disconnects and idle session expiry use controlled clocks. A write outage was simulated. The local Chrome run used independent contexts and viewport emulation at 375, 768 and 1120 pixels. Physical mobile devices, load, an actual database outage and recovery of interrupted games after host restarts have not been tested.
- The server keeps live rooms, sessions and retry queues in memory. A crash loses that state. The local run does not establish production availability.
