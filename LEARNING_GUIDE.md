# Follow one guess through Hidden Word Duel

Start two browser sessions and join a private room. Keep the Network tab open in one browser. Select the WebSocket connection and watch its messages while the other player guesses.

## 1. From form to socket

Read `web/app/page.tsx` and `server/src/auth.ts`. The signup form makes an HTTP request. Nest creates a random salt and derives a password hash with scrypt. At login it repeats the calculation and compares the bytes. The browser receives a random session token and keeps it in session storage so a reload can reconnect. A socket expires with the original 24-hour session, even when it is idle.

HTTP works for a single question and answer. A WebSocket stays connected, so the server can send a new letter to both players even when nobody clicks.

## 2. From lobby to game

Find `lobby` in `server/src/gateway.ts`. The waiting map associates each player with a private code or an empty string for random matchmaking. A second player must match that value. The server puts both sockets in a room named after a new match UUID. Sending to that room reaches just those players. The active map prevents a second game under the same ID.

Open `shared/duel.ts` alongside the gateway. A TypeScript type helps the editor catch mistakes, but a browser can send arbitrary data. The gateway checks membership, then the engine checks the payload at runtime.

## 3. Try a five-second tick

Read `start`, `begin`, `view` and `advance` in `server/src/game.ts`. Imagine a tick beginning at 12,000 ms. Its deadline is 17,000 ms. A guess received at 16,999 qualifies. One at 17,000 is late, even if the timer callback runs at 17,006. The next deadline is based on 17,000, so small delays do not accumulate.

The server sends a fresh snapshot each second. In `web/app/arena.tsx`, the browser subtracts serverNow from deadline and animates the remaining time locally. Only the server changes the tick.

## 4. Trace a guess

The React form calls `guess`. The gateway identifies the socket owner and calls `Game.submit`. The engine checks player, round, tick, deadline and prior guesses. It trims spaces, converts letters to uppercase and checks length. A valid wrong guess uses the slot. An invalid request does not.

The guesses map is updated before any database operation can finish. This prevents two rapid requests from both claiming the same slot. A first correct answer closes admission to later milliseconds. The engine allows the other player to draw in that exact millisecond. Look at `server/test/game.ts` to see how the tests control time without depending on network speed.

## 5. Watch the tiles

For APPLE the initial mask is five false values. If index 1 opens, the browser sees the first P. Index 2 stays hidden even though it contains the same letter. The next random selection uses only the four remaining indices. Compare `currentWord` with the output of `view`. Only finished words enter history.

## 6. Follow a database write

Read `server/prisma/schema.prisma` from Player through Guess. A match references two players. A round belongs to one match. A guess belongs to a round and a player. The unique key combines round, player and tick, giving a second check against duplicates.

Prisma translates TypeScript calls into database operations. In `server/src/store.ts`, each match has a queue. If a write fails, later writes wait while it retries. A transaction groups related updates so they succeed together or roll back together. Only a match still marked ongoing can transition to completed and credit the winner. This protects the total if a response gets lost and the operation runs twice. In server/test/retry.ts, the live test lets PostgreSQL commit, simulates losing the response and checks that a retry leaves exactly one win.

## 7. Reload during a round

Watch the other window while refreshing. The server first settles any tick or grace deadline that has already passed. It then stores the remaining tick time and starts a separate grace deadline. The returning socket authenticates, rejoins the match and receives the visible state. Existing guess locks remain. A timeout awards the match to the remaining player without adding a guessed word to their score.

For a practice exercise, change the dictionary in a local branch to contain several words with repeated letters. Predict the reveal masks, run the tests and compare them with the messages in the browser.
