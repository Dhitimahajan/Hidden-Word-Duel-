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
test("last millisecond draw in either order, no reveal or double score", () => {
  for (const [first, second] of [
    ["a", "b"],
    ["b", "a"],
  ]) {
    const { g, events, hit } = setup();
    hit(first, "APPLE", 4999);
    g.advance(4999);
    hit(second, "APPLE", 4999);
    g.advance(5000);
    g.advance(5000);
    assert.deepEqual(g.scores, [0, 0]);
    assert.equal(g.history[0].reason, "draw");
    assert.equal(events.filter((e) => e === "roundEnd").length, 1);
    assert.ok(!events.includes("revealTile"));
  }
});
test("a correct answer just before expiry beats a late packet even before scheduler runs", () => {
  const { g, hit, events } = setup();
  hit("b", "apple", 4999);
  assert.match(hit("a", "apple", 5000), /Late/);
  g.advance(5010);
  assert.deepEqual(g.scores, [0, 1]);
  assert.ok(!events.includes("revealTile"));
});
test("delayed scheduler stays anchored and rejects stale round IDs", () => {
  const { g, events, hit } = setup();
  g.advance(5100);
  g.advance(5100);
  assert.equal(g.deadline, 10000);
  assert.equal(events.filter((e) => e === "revealTile").length, 1);
  const roundId = g.roundId;
  hit("a", "APPLE", 5200);
  g.advance(5210);
  g.advance(9210);
  assert.match(
    g.submit(
      "a",
      { roundId, playerId: "a", tick: 1, timestamp: 9211, guessText: "APPLE" },
      9211,
    ),
    /Invalid round/,
  );
});
test("pause preserves locks, tile mask and time left through two reconnects", () => {
  const { g, hit } = setup();
  g.advance(5000);
  hit("a", "grape", 5500);
  const mask = g.revealedTiles.slice();
  g.disconnect("b", 6000);
  g.disconnect("a", 6100);
  assert.match(hit("b", "apple", 6300), /Late/);
  g.reconnect("b", 7000);
  g.reconnect("a", 8000);
  assert.equal(g.deadline, 12000);
  assert.match(hit("a", "APPLE", 8100), /Already/);
  assert.deepEqual(g.revealedTiles, mask);
  g.advance(12000);
  assert.equal(g.tick, 3);
});
test("an expired grace period wins even if the other socket drops before the scheduler runs", () => {
  const { g } = setup();
  g.disconnect("a", 100);
  g.disconnect("b", 10100);
  g.advance(20200);
  assert.equal(g.winner, "b");
});
test("a duplicate disconnect cannot renew an expired player's grace", () => {
  const { g } = setup();
  g.disconnect("a", 100);
  g.disconnect("b", 4000);
  g.reconnect("a", 10200);
  g.disconnect("a", 10300);
  g.reconnect("b", 10400);
  assert.equal(g.winner, "b");
});
test("a tick due at disconnect reveals once before pausing", () => {
  const { g } = setup();
  g.disconnect("b", 5000);
  assert.equal(g.tick, 2);
  assert.equal(g.revealedTiles.filter(Boolean).length, 1);
  g.reconnect("b", 6000);
  assert.equal(g.deadline, 11000);
});
