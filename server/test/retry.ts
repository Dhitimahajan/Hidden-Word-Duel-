import { randomBytes } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { Store } from "../src/store";
import { Game } from "../src/game";

test(
  "temporary write failure retries before the next operation",
  { timeout: 5000 },
  async () => {
    const log: string[] = [];
    let done!: () => void;
    const finished = new Promise<void>((resolve) => {
      done = resolve;
    });
    // Use the real queue with a fake database boundary. No live credentials needed.
    const store = Object.create(Store.prototype, {
      pending: { value: new Map() },
      $transaction: {
        value: async () => {
          log.push("round");
          if (log.length === 1) throw Error("simulated outage");
        },
      },
      guess: {
        value: {
          createMany: async () => {
            log.push("guess");
            done();
          },
        },
      },
    }) as Store;
    const g = new Game(
      ["a", "b"].map((id) => ({ id, username: id, totalWins: 0 })),
      () => {},
      (game, entry) => store.record(game, entry),
      () => "APPLE",
    );
    g.start(0);
    g.submit(
      "a",
      {
        playerId: "a",
        roundId: g.roundId,
        tick: 1,
        timestamp: 1,
        guessText: "BERRY",
      },
      1,
    );
    await finished;
    assert.deepEqual(log, ["round", "round", "guess"]);
  },
);
test(
  "a lost acknowledgement after PostgreSQL commits cannot credit a win twice",
  { skip: !process.env.LIVE_TEST, timeout: 15000 },
  async () => {
    const db = new Store();
    const id = Date.now().toString(36);
    const players = await Promise.all(
      ["a", "b"].map((username) =>
        db.player.create({
          data: {
            username: "retry" + username + id,
            passwordHash:
              randomBytes(16).toString("hex") +
              ":" +
              randomBytes(64).toString("hex"),
          },
          select: { id: true, username: true, totalWins: true },
        }),
      ),
    );
    let writes = 0;
    // Delegate to a real PostgreSQL transaction, then simulate losing its success response.
    const queue = Object.create(Store.prototype, {
      pending: { value: new Map() },
      $transaction: {
        value: async (fn: Parameters<Store["$transaction"]>[0]) => {
          await db.$transaction(fn);
          if (++writes === 3) throw Error("simulated acknowledgement loss");
        },
      },
    }) as Store;
    try {
      const game = new Game(
        players,
        () => {},
        (g) => queue.record(g),
        () => "APPLE",
      );
      game.start(0);
      game.disconnect(players[1].id, 100, true);
      const pending = Reflect.get(queue, "pending").get(game.matchId);
      await pending;
      assert.equal(writes, 4);
      const saved = await db.match.findUniqueOrThrow({
        where: { id: game.matchId },
        include: { player1: true, rounds: true },
      });
      assert.equal(saved.status, "completed");
      assert.equal(saved.winnerId, players[0].id);
      assert.equal(saved.player1.totalWins, 1);
      assert.equal(saved.rounds.length, 1);
      assert.ok(saved.rounds[0].endedAt);
    } finally {
      await db.$disconnect();
    }
  },
);
