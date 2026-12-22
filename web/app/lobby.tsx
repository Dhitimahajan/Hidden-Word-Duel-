import { useState } from "react";
import type { Player, Lobby, Mode } from "../../shared/duel";
export function Tiles({ letters }: { letters: string[] }) {
  return (
    <div className="tiles">
      {letters.map((letter, i) => (
        <span
          key={i}
          className={"tile " + (letter ? "show" : "")}
          aria-label={letter || "Hidden"}
        >
          {letter}
        </span>
      ))}
    </div>
  );
}
export function Auth({
  login,
  error,
  busy,
}: {
  login: (signup: boolean, name: string, password: string) => void;
  error: string;
  busy: boolean;
}) {
  const [signup, set] = useState(true);
  return (
    <section className="grid items-center gap-10 md:grid-cols-2 md:gap-14 max-w-[960px]">
      <div className="text-center space-y-7">
        <Tiles letters={[..."DUEL"]} />
        <h1 className="md:text-[1.8rem] lg:text-[2rem]">Hidden Word Duel</h1>
        <p className="text-lg max-w-xs mx-auto">
          Guess the word before your rival does. A new letter appears every 5
          seconds.
        </p>
      </div>
      <form
        className="panel grid gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          login(signup, String(f.get("name")), String(f.get("password")));
        }}
      >
        <div className="flex gap-3">
          {["Sign up", "Log in"].map((label, i) => (
            <button
              type="button"
              key={label}
              aria-pressed={signup === !i}
              className={signup === !i ? "primary" : ""}
              onClick={() => set(!i)}
            >
              {label}
            </button>
          ))}
        </div>
        <label>
          Username
          <input
            required
            name="name"
            autoComplete="username"
            pattern="[a-zA-Z0-9_]{3,18}"
            title="3 to 18 letters, digits or underscores"
            placeholder={signup ? "Pick a unique name" : "Your username"}
          />
        </label>
        <label>
          Password
          <input
            required
            type="password"
            name="password"
            autoComplete={signup ? "new-password" : "current-password"}
            minLength={8}
            maxLength={128}
            placeholder="At least 8 characters"
          />
        </label>
        <button disabled={busy} className="primary">
          {busy ? "Connecting…" : signup ? "Create account" : "Log in"}
        </button>
        {error && (
          <p role="alert" className="text-[#a3124f]">
            {error}
          </p>
        )}
      </form>
    </section>
  );
}
export function Waiting({
  me,
  room,
  send,
  logout,
}: {
  me: Player;
  room: Lobby;
  send: (mode: Mode, code?: string) => void;
  logout: () => void;
}) {
  return (
    <section className="space-y-6">
      <header className="flex justify-between items-center gap-3 flex-wrap">
        <h1>Lobby</h1>
        <span>
          {me.username}, {me.totalWins} total wins
        </span>
      </header>
      <div className="panel flex flex-wrap justify-between items-center gap-3">
        <h2>{me.username} (you)</h2>Connected
      </div>
      <div
        className="panel flex flex-wrap justify-between items-center gap-3"
        aria-live="polite"
      >
        <h2 className={room.waiting ? "animate-pulse" : ""}>
          {room.waiting ? "Waiting for an opponent…" : "Ready to play?"}
        </h2>
        {room.code ? (
          <strong>Room code {room.code}</strong>
        ) : (
          <span>
            {room.online} online · {room.queued} waiting
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-4">
        {room.waiting ? (
          <button onClick={() => send("leave")}>Cancel search</button>
        ) : (
          <>
            <button className="primary" onClick={() => send("random")}>
              Find a match
            </button>
            <button onClick={() => send("create")}>Create room</button>
          </>
        )}
        <button onClick={logout}>Leave lobby</button>
      </div>
      {!room.waiting && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(
              "join",
              String(new FormData(e.currentTarget).get("code"))
                .trim()
                .toUpperCase(),
            );
          }}
        >
          <label htmlFor="code">Join with a room code</label>
          <div className="flex gap-3 items-end">
            <input
              id="code"
              name="code"
              required
              maxLength={6}
              placeholder="e.g. K7Q2"
            />
            <button>Join</button>
          </div>
        </form>
      )}
      <p>
        First to 3 points wins. The round starts when both players are
        connected.
      </p>
      <details>
        <summary className="cursor-pointer font-bold">How to play</summary>
        <p className="mt-2">
          Guess the full word once every 5 seconds. Each missed tick reveals one
          random tile. First correct guess earns a point. Equal server
          milliseconds or all tiles revealed means no points. If you disconnect,
          return within 10 seconds to avoid forfeiting the match.
        </p>
      </details>
    </section>
  );
}
