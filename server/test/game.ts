import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game";
function setup() {
  const events: string[] = [];
  const g = new Game(
    ["a", "b"].map((id) => ({ id, username: id, totalWins: 0 })),
    (e) => events.push(e),
    () => {},
    () => "APPLE",
  );
  g.start(0);
  const hit = (playerId = "a", guessText = " apple ", now = 1, tick = g.tick) =>
    g.submit(
      playerId,
      { roundId: g.roundId, playerId, timestamp: 0, tick, guessText },
      now,
    );
  return { g, events, hit };
}
test("reject impostors, malformed words, duplicate slots and stale ticks", () => {
  const { g, hit } = setup();
  assert.match(hit("c"), /Unauthorized/);
  assert.match(hit("a", "ab"), /full/);
  assert.match(hit("a", "grape"), /Not the word/);
  assert.match(hit(), /Already/);
  assert.match(hit("b", "apple", 5000), /Late/);
  g.advance(5000);
  assert.match(hit("a", "apple", 5001, 1), /Late/);
  assert.equal(JSON.stringify(g.view(5001)).includes("APPLE"), false);
});
test("same server millisecond draws, later arrival loses", () => {
  const { g, hit } = setup();
  hit();
  hit("b");
  assert.equal(g.history[0].reason, "draw");
  assert.deepEqual(g.scores, [0, 0]);
  g.advance(4001);
  hit("a", "apple", 4010);
  assert.match(hit("b", "apple", 4011), /Late/);
  g.advance(4011);
  assert.deepEqual(g.scores, [1, 0]);
});
test("all repeated positions revealed exactly once, no score", () => {
  const { g, events } = setup();
  for (let i = 1; i <= 5; i++) {
    g.advance(i * 5000);
    assert.equal(g.revealedTiles.filter(Boolean).length, i);
  }
  assert.equal(events.filter((e) => e === "tickEnd").length, 5);
  assert.equal(g.history[0].winner, null);
  assert.deepEqual(g.scores, [0, 0]);
});
test("first to three, one completion", () => {
  const { g, events, hit } = setup();
  for (let n = 0; n < 3; n++) {
    const t = n * 4002;
    hit("b", "apple", t + 1);
    g.advance(t + 2);
    g.advance(t + 4002);
  }
  g.advance(20000);
  assert.equal(g.winner, "b");
  assert.equal(events.filter((e) => e === "matchEnd").length, 1);
});
test("pause, resume, forfeit and abandonment", () => {
  const { g } = setup();
  g.disconnect("a", 2500);
  g.reconnect("a", 7000);
  assert.equal(g.deadline, 9500);
  g.disconnect("b", 8000);
  g.advance(18000);
  assert.equal(g.winner, "a");
  const other = setup().g;
  other.disconnect("a", 1);
  other.disconnect("b", 2);
  other.advance(10002);
  assert.equal(other.phase, "finished");
  assert.equal(other.winner, null);
});
