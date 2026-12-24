"use client";
import { useState, useEffect, useRef } from "react";
import { io, type Socket } from "socket.io-client";
import type { Player, State, Lobby, Mode, Submission } from "../../shared/duel";
import { Auth, Waiting } from "./lobby";
import { Arena } from "./arena";
const api =
  process.env.NEXT_PUBLIC_DUEL_COMBINED === "1"
    ? ""
    : process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
export default function Page() {
  const [token, setToken] = useState(""),
    [me, user] = useState<Player>(),
    [game, update] = useState<State>(),
    [room, lobby] = useState<Lobby>({ online: 0, queued: 0 }),
    [error, warn] = useState(""),
    [notice, note] = useState(""),
    [lost, offline] = useState(0),
    [busy, loading] = useState(false);
  const socket = useRef<Socket | null>(null);
  useEffect(() => setToken(sessionStorage.getItem("duel") || ""), []);
  function reset() {
    sessionStorage.removeItem("duel");
    setToken("");
    user(undefined);
    update(undefined);
    offline(0);
    warn("");
    note("");
    loading(false);
  }
  useEffect(() => {
    if (!token) return;
    const s = io(api || undefined, {
      transports: ["websocket"],
      auth: { token },
    });
    socket.current = s;
    let key = "";
    s.on("profile", (p: Player) => {
      user(p);
      offline(0);
      warn("");
      loading(false);
    });
    s.on("lobby", (r: Lobby) => {
      lobby(r);
      update(undefined);
      warn("");
    });
    s.on("state", (g: State) => {
      const k = g.roundId + g.tick;
      if (k !== key) {
        key = k;
        note("");
        warn("");
      }
      update(g);
    });
    s.on("feedback", note);
    s.on("problem", warn);
    s.on("disconnect", () => {
      if (s.active) offline((t) => t || Date.now() + 10000);
    });
    s.on("connect_error", (e) => {
      if (!s.active) {
        reset();
        warn(e.message);
      } else {
        warn("Server unavailable. Retrying…");
        loading(false);
      }
    });
    s.on("signedOut", () => reset());
    return () => {
      s.disconnect();
    };
  }, [token]);
  async function login(signup: boolean, username: string, password: string) {
    loading(true);
    warn("");
    try {
      const response = await fetch(api + (signup ? "/signup" : "/login"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.message);
      sessionStorage.setItem("duel", data.token);
      setToken(data.token);
    } catch (e) {
      warn(e instanceof Error ? e.message : "Check your connection");
      loading(false);
    }
  }
  function send(mode: Mode, code?: string) {
    warn("");
    socket.current?.emit("lobby", { mode, code });
  }
  function guess(guessText: string) {
    if (!game || !me) return;
    socket.current?.emit("submitGuess", {
      playerId: me.id,
      roundId: game.roundId,
      tick: game.tick,
      guessText,
      timestamp: Date.now(),
    } satisfies Submission);
  }
  return (
    <main>
      <div className="min-w-0">
        {!me ? (
          <Auth {...{ login, error, busy }} />
        ) : game ? (
          <Arena
            game={game}
            id={me.id}
            lost={lost}
            leave={() => (lost ? reset() : send("leave"))}
            again={() => send("random")}
            guess={guess}
            notice={notice}
          />
        ) : lost ? (
          <section>
            <h2>Reconnecting…</h2>
            <button onClick={reset}>Leave lobby</button>
          </section>
        ) : (
          <Waiting
            me={me}
            room={room}
            send={send}
            logout={() => {
              socket.current?.emit("logout");
              reset();
            }}
          />
        )}
        {me && error && (
          <p role="alert" className="error mt-4 mx-auto max-w-xl">
            {error}
          </p>
        )}
      </div>
    </main>
  );
}
