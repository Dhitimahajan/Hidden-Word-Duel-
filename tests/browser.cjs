const { chromium } = require("../tmp/node_modules/playwright"),
  assert = require("node:assert/strict"),
  { PrismaClient } = require("@prisma/client");
const db = new PrismaClient(),
  suffix = Date.now().toString().slice(-6),
  password = require("crypto").randomBytes(10).toString("hex");
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  const a = await b.newPage({ viewport: { width: 1120, height: 700 } }),
    c = await b.newPage({ viewport: { width: 375, height: 812 } });
  const click = (p, name) =>
    p.getByRole("button", { name, exact: true }).click();
  async function shot(p, name) {
    await p.screenshot({ path: "tmp/" + name + ".png", fullPage: true });
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  try {
    for (const [p, name] of [
      [a, "aman"],
      [c, "riya"],
    ]) {
      p.setDefaultTimeout(9000);
      p.on("pageerror", (e) => console.error(e.message));
      await p.goto("http://localhost:3000", { waitUntil: "networkidle" });
      await p.fill("[name=name]", name + suffix);
      await p.fill("[name=password]", password);
      await click(p, "Create account");
      await p.waitForSelector('h1:text("Lobby")');
    }
    console.log("signed up both");
    await click(a, "Create room");
    let code = (await a.locator('strong:text("Room code")').innerText())
      .split(" ")
      .pop();
    await shot(a, "lobby");
    await c.fill("#code", code);
    await click(c, "Join");
    await a.waitForSelector("#guess");
    await c.waitForSelector("#guess");
    await shot(c, "mobile");
    await c.setViewportSize({ width: 768, height: 1024 });
    await shot(c, "tablet");
    await c.setViewportSize({ width: 375, height: 812 });
    await a.fill("#guess", "Z".repeat(await a.locator(".tile").count()));
    await click(a, "Lock in guess");
    await c.getByText(/has locked/).waitFor();
    await a.getByText(/Not the word/).waitFor();
    await a.locator(".tile.show").first().waitFor();
    await shot(a, "arena");
    console.log("private match, incorrect lock, reveal");
    await c.reload();
    await c.waitForSelector("#guess");
    console.log("reload rejoined");
    let id;
    for (let i = 1; i <= 3; i++) {
      await a.waitForSelector("#guess");
      await new Promise((r) => setTimeout(r, 500));
      const round = await db.round.findFirstOrThrow({
        where: {
          roundNumber: i,
          match: { player1: { username: "aman" + suffix } },
        },
      });
      id = round.matchId;
      await a.fill("#guess", round.word);
      await click(a, "Lock in guess");
      await a.getByText("You got it!").waitFor();
      if (i === 1) await shot(a, "round");
    }
    await a.getByText("You win the match!").waitFor();
    await c.getByText("You lost the match").waitFor();
    await shot(c, "final");
    await new Promise((r) => setTimeout(r, 500));
    const m = await db.match.findUniqueOrThrow({
      where: { id },
      include: { player1: true, rounds: { include: { guesses: true } } },
    });
    assert.equal(m.score1, 3);
    assert.equal(m.player1.totalWins, 1);
    assert.equal(m.status, "completed");
    assert.equal(m.rounds.flatMap((r) => r.guesses).length, 4);
    console.log("3-0, four guesses, 3 rounds and totalWins verified");
    await click(a, "Play again");
    await click(c, "Play again");
    await a.waitForSelector("#guess");
    await c.close();
    await a.getByText(/disconnected/).waitFor();
    await shot(a, "lost");
    await a.getByText("You win the match!").waitFor({ timeout: 16000 });
    console.log("random replay + timeout win");
    await click(a, "Back to lobby");
    await a.getByText(/2 total wins/).waitFor();
  } finally {
    for (const p of [a, c])
      if (!p.isClosed())
        console.log((await p.locator("body").innerText()).slice(0, 260));
    await b.close();
    await db.$disconnect();
  }
})();
