import test from "node:test";
import assert from "node:assert/strict";
import { io, Socket } from "socket.io-client";
import { randomBytes } from "node:crypto";
import type { State } from "../../shared/duel";
import { PrismaClient } from "@prisma/client";
const api = "http://127.0.0.1:" + (process.env.PORT || 3001);
function event(s: Socket, name: string) {
  return new Promise<any>((resolve, reject) => {
    const t = setTimeout(
      () => reject(Error("Timed out waiting for " + name)),
      8000,
    );
    s.once(name, (value) => {
      clearTimeout(t);
      resolve(value);
    });
  });
}
test(
  "live HTTP, WebSocket room isolation, deadlines and PostgreSQL",
  { skip: !process.env.LIVE_TEST },
  async () => {
    const db = new PrismaClient();
    const sockets: Socket[] = [];
    const suffix = randomBytes(5).toString("hex"),
      password = randomBytes(16).toString("hex");
    const auth = (route: string, n: number, pw = password) =>
      fetch(api + "/" + route, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "test" + n + suffix, password: pw }),
      });
    const open = (token: string) => {
      const s = io(api, {
        transports: ["websocket"],
        auth: { token },
        reconnection: false,
      });
      sockets.push(s);
      return s;
    };
    try {
      const bad = open("invalid");
      await event(bad, "connect_error");
      const players = [];
      for (let i = 0; i < 4; i++) {
        const res = await auth("signup", i);
        assert.equal(res.status, 201);
        const { token } = await res.json();
        const s = open(token);
        const profile = await event(s, "profile");
        assert.ok(!profile.passwordHash);
        players.push({ s, id: profile.id, token });
      }
      assert.equal((await auth("signup", 0)).status, 409);
      assert.equal((await auth("signup", 5, "short")).status, 400);
      assert.equal((await auth("login", 0, "incorrect")).status, 401);
      assert.equal((await auth("login", 0)).status, 201);
      const [a, b, c, d] = players.map((p) => p.s);
      a.emit("submitGuess", {});
      assert.match(await event(a, "problem"), /No active/);
      async function pair(x: Socket, y: Socket): Promise<State> {
        const start = event(x, "startRound");
        const states = Promise.all([event(x, "state"), event(y, "state")]);
        x.emit("lobby", { mode: "random" });
        y.emit("lobby", { mode: "random" });
        const [first, second] = await states;
        assert.equal(first.deadline, second.deadline);
        assert.equal(first.matchId, second.matchId);
        assert.ok(first.tiles.every((v: string) => !v));
        assert.deepEqual(await start, {
          roundId: first.roundId,
          wordLength: first.tiles.length,
        });
        assert.ok(!first.currentWord);
        assert.ok(
          !JSON.stringify(first).match(
            /passwordHash|guessText|currentWord|token|DATABASE_URL/,
          ),
        );
        return first;
      }
      const one = await pair(a, b),
        two = await pair(c, d);
      assert.notEqual(one.matchId, two.matchId);
      const packet = {
        playerId: players[0].id,
        tick: 1,
        guessText: "Z".repeat(one.tiles.length),
        timestamp: 1,
        roundId: one.roundId,
      };
      a.emit("lobby", { mode: "random" });
      assert.match(await event(a, "problem"), /Already/);
      a.emit("submitGuess", { ...packet, playerId: players[1].id });
      assert.match(await event(a, "feedback"), /Unauthorized/);
      a.emit("submitGuess", { ...packet, roundId: two.roundId });
      assert.match(await event(a, "feedback"), /Invalid round/);
      const next = Promise.all([event(a, "tickStart"), event(b, "tickStart")]);
      const isolated = event(d, "state");
      const received: State[] = [];
      d.on("state", (state) => received.push(state));
      const opponent = event(b, "state");
      a.emit("submitGuess", { ...packet, timestamp: "invalid" });
      assert.match(await event(a, "feedback"), /full word/);
      a.emit("submitGuess", packet);
      assert.match(await event(a, "feedback"), /Not the word/);
      a.emit("submitGuess", packet);
      assert.match(await event(a, "feedback"), /Already/);
      assert.ok(!JSON.stringify(await opponent).includes(packet.guessText));
      const untouched = await isolated;
      assert.equal(untouched.matchId, two.matchId);
      assert.equal(untouched.locked.length, 0);
      const [tick, other] = await next;
      assert.equal(tick.deadline, other.deadline);
      assert.equal(tick.deadline - one.deadline, 5000);
      a.emit("submitGuess", packet);
      assert.match(await event(a, "feedback"), /Late/);
      assert.equal(
        await db.guess.count({ where: { roundId: one.roundId } }),
        1,
      );
      assert.ok(
        received.every(
          (state) => state.matchId === two.matchId && !state.locked.length,
        ),
      );
      // Disconnect after locking, then reauthenticate and verify the same room and slot.
      a.emit("submitGuess", { ...packet, tick: 2 });
      assert.match(await event(a, "feedback"), /Not the word/);
      const pause = new Promise<State>((resolve) =>
        b.on("state", (state) => {
          if (state.offline.length) resolve(state);
        }),
      );
      a.disconnect();
      const paused = await Promise.race([
        pause,
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(Error("no pause")), 4000).unref(),
        ),
      ]);
      assert.deepEqual(paused.offline, [players[0].id]);
      const returned = open(players[0].token);
      const restored = await event(returned, "state");
      assert.equal(restored.matchId, one.matchId);
      assert.deepEqual(restored.tiles, paused.tiles);
      assert.deepEqual(restored.locked, [players[0].id]);
      assert.deepEqual(restored.offline, []);
      returned.emit("submitGuess", { ...packet, tick: 2 });
      assert.match(await event(returned, "feedback"), /Already/);
      for (const s of [returned, c]) {
        s.emit("lobby", { mode: "leave" });
        await event(s, "matchEnd");
      }
      const gone = event(b, "disconnect");
      b.emit("logout");
      await gone;
      await event(open(players[1].token), "connect_error");
    } finally {
      sockets.forEach((s) => s.disconnect());
      await db.$disconnect();
    }
  },
);
