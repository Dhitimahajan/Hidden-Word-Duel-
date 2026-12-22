import { useEffect, useState } from "react";
import { TICK, type State } from "../../shared/duel";
import { Tiles } from "./lobby";
export function Arena({
  game: g,
  id,
  leave,
  again,
  guess,
  notice,
  lost,
}: {
  game: State;
  id: string;
  leave: () => void;
  again: () => void;
  guess: (s: string) => void;
  notice: string;
  lost: number;
}) {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    const end = lost || Date.now() + g.deadline - g.serverNow;
    const refresh = () => setLeft(Math.max(0, end - Date.now()));
    refresh();
    const t = setInterval(refresh, 50);
    return () => clearInterval(t);
  }, [g, lost]);
  const i = g.players.findIndex((p) => p.id === id),
    other = g.players[1 - i],
    locked = g.locked.includes(id);
  const last = g.history.at(-1),
    sec = Math.ceil(left / 1000);
  const board = (
    <header className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
      <strong className="arcade gold">You {g.scores[i]}</strong>
      <span className="text-center">
        Round {g.roundNumber}
        <br />
        First to 3
      </span>
      <strong className="arcade pink text-right">
        {g.scores[1 - i]} {other.username}
      </strong>
    </header>
  );
  if (g.phase === "finished")
    return (
      <section className="text-center space-y-7">
        <h1>
          {!g.winner
            ? "Match abandoned"
            : g.winner === id
              ? "You win the match!"
              : "You lost the match"}
        </h1>
        <div className="arcade flex justify-center items-center gap-8">
          <span className="gold text-7xl">{g.scores[i]}</span>to
          <span className="pink text-7xl">{g.scores[1 - i]}</span>
        </div>
        <div className="panel space-y-2">
          {g.history.map((r, n) => (
            <p key={n}>
              Round {n + 1} · <b>{r.word}</b> ·{" "}
              {r.winner
                ? r.winner === id
                  ? "You"
                  : other.username
                : r.reason === "draw"
                  ? "Draw"
                  : "No points"}
            </p>
          ))}
          {g.winner && Math.max(...g.scores) < 3 && (
            <b>Match decided by forfeit</b>
          )}
        </div>
        <div className="flex flex-wrap justify-center gap-4">
          <button className="primary" onClick={again}>
            Play again
          </button>
          <button onClick={leave}>Back to lobby</button>
        </div>
      </section>
    );
  if (lost || g.offline.length)
    return (
      <section className="space-y-7">
        {board}
        <Tiles letters={g.tiles} />
        <div className="panel text-center space-y-5">
          <h2>{lost ? "Reconnecting…" : other.username + " disconnected"}</h2>
          <p>
            {lost
              ? "Rejoin within 10 seconds to keep playing."
              : "If your rival doesn’t return in time, you win."}
          </p>
          <h1 className="pink">{sec} s</h1>
          <button onClick={leave}>Leave match</button>
        </div>
      </section>
    );
  if (g.phase === "result" && last)
    return (
      <section className="space-y-8">
        {board}
        <h1 className="text-center">
          {last.winner === id
            ? "You got it!"
            : last.winner
              ? other.username + " takes the round"
              : last.reason === "draw"
                ? "Draw. No points."
                : "Nobody got it. No points."}
        </h1>
        <Tiles letters={[...last.word]} />
        <p className="text-center">
          {Math.max(...g.scores) >= 3 ? "Match result" : "Next round starts"} in{" "}
          {sec} s
        </p>
      </section>
    );
  return (
    <section className="space-y-6">
      {board}
      <h2 className="text-[#14163a] bg-white rounded-lg w-fit px-3 py-1">
        Tick {g.tick} of {g.tiles.length} · {sec} s left
      </h2>
      <div className="h-3 bg-white rounded-full overflow-hidden">
        <div
          className="primary h-full transition-[width] duration-75 ease-linear"
          style={{ width: Math.min(100, (left / TICK) * 100) + "%" }}
        />
      </div>
      <Tiles letters={g.tiles} />
      <p>
        {g.tiles.length} letters. {g.tiles.filter((x) => !x).length} still
        hidden.
      </p>
      <form
        key={g.roundId + g.tick}
        onSubmit={(e) => {
          e.preventDefault();
          guess(String(new FormData(e.currentTarget).get("guess")));
        }}
      >
        <label htmlFor="guess">Your guess (one per tick)</label>
        <div className="mt-2 flex flex-col sm:flex-row gap-3 sm:items-end">
          <input
            autoFocus
            required
            id="guess"
            name="guess"
            pattern={"[A-Za-z]{" + g.tiles.length + "}"}
            title={"Enter " + g.tiles.length + " letters"}
            autoComplete="off"
            disabled={locked}
            placeholder="Type the full word"
          />
          <button disabled={locked || !left} className="primary shrink-0">
            {locked ? "Guess locked" : "Lock in guess"}
          </button>
        </div>
      </form>
      <div className="panel" role="status">
        <b>
          {notice ||
            (locked
              ? "Guess locked. Wait for the next tick."
              : "Make your guess before time runs out.")}
        </b>
        <p>
          {other.username}{" "}
          {g.locked.includes(other.id)
            ? "has locked in a guess."
            : "is thinking…"}
        </p>
      </div>
    </section>
  );
}
