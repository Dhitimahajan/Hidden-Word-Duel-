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
