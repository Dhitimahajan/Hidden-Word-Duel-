import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
} from "@nestjs/websockets";
import { Server, Socket } from "socket.io";
import { randomInt } from "node:crypto";
import { Sessions } from "./auth";
import { Game } from "./game";
import { Store } from "./store";
import type { Mode, Submission, State } from "../../shared/duel";

@WebSocketGateway({
  transports: ["websocket"],
  maxHttpBufferSize: 2048,
  pingInterval: 2000,
  pingTimeout: 3000,
  allowRequest: (
    req: { headers: { origin?: string } },
    cb: (err: string | null, ok: boolean) => void,
  ) =>
    cb(
      null,
      !req.headers.origin || req.headers.origin === process.env.WEB_ORIGIN,
    ),
})
export class DuelGateway {
  @WebSocketServer() io!: Server;
  constructor(
    private sessions: Sessions,
    private db: Store,
  ) {}
  private clients = new Map<string, Socket>();
  private waiting = new Map<string, string>();
  private games = new Map<string, Game>();
  private active = new Map<string, Game>();
  private recent = new Map<string, { state: State; expires: number }>();
  private timer?: NodeJS.Timeout;
  afterInit(io: Server) {
    io.use((s, next) => {
      const player = this.sessions.get(s.handshake.auth?.token);
      if (!player) return next(new Error("Please log in again."));
      s.data.player = player;
      next();
    });
    // One interval for all rooms, deadlines stay anchored to the prior tick.
    let sync = 0,
      clean = 0;
    this.timer = setInterval(() => {
      const now = Date.now();
      for (const g of this.games.values()) {
        const { phase, tick, roundId } = g;
        g.advance(now);
        if (
          now >= sync ||
          phase !== g.phase ||
          tick !== g.tick ||
          roundId !== g.roundId
        )
          this.publish(g);
      }
      if (now >= sync) sync = now + 1000;
      if (now >= clean) {
        this.sessions.clean();
        for (const [id, r] of this.recent)
          if (r.expires < now && !this.clients.has(id)) this.recent.delete(id);
        clean = now + 60000;
      }
    }, 10);
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  handleConnection(s: Socket) {
    const p = s.data.player,
      id = p.id;
    const old = this.clients.get(id);
    this.clients.set(id, s);
    if (old) {
      old.emit("signedOut");
      old.disconnect();
    }
    // Inbound middleware alone leaves idle sockets subscribed past session expiry.
    const expiry = setTimeout(() => {
      s.emit("signedOut");
      s.disconnect();
    }, this.sessions.remaining(s.handshake.auth.token));
    s.once("disconnect", () => clearTimeout(expiry));
    // Bound event volume before Nest dispatches packets to handlers.
    let count = 0,
      start = Date.now();
    s.use((_, next) => {
      if (Date.now() - start >= 1000) {
        start = Date.now();
        count = 0;
      }
      if (++count > 25 || !this.sessions.get(s.handshake.auth.token)) {
        s.emit("signedOut");
        s.disconnect();
        return;
      }
      next();
    });
    s.emit("profile", p);
    const g = this.active.get(id);
    if (g) {
      s.join(g.matchId);
      g.reconnect(id, Date.now());
      this.publish(g);
    } else if (this.recent.has(id)) s.emit("state", this.recent.get(id)!.state);
    this.refresh();
  }
  handleDisconnect(s: Socket) {
    const id = s.data.player?.id;
    if (this.clients.get(id) !== s) return;
    this.clients.delete(id);
    this.waiting.delete(id);
    const g = this.active.get(id);
    if (g) {
      g.disconnect(id, Date.now());
      this.publish(g);
    }
    this.refresh();
  }
  @SubscribeMessage("logout") logout(s: Socket) {
    this.sessions.revoke(s.handshake.auth.token);
    s.disconnect();
  }
  private refresh() {
    for (const [id, s] of this.clients) {
      if (this.active.has(id) || this.recent.has(id)) continue;
      const code = this.waiting.get(id);
      s.emit("lobby", {
        online: this.clients.size,
        queued: this.waiting.size,
        waiting: code !== undefined,
        code: code || undefined,
      });
    }
  }
  @SubscribeMessage("lobby") lobby(
    s: Socket,
    data: { mode: Mode; code?: string },
  ) {
    const id = s.data.player.id,
      mode = data?.mode;
    if (this.clients.get(id) !== s) return;
    const current = this.active.get(id);
    if (current) {
      if (mode !== "leave") {
        s.emit("problem", "Already in a match.");
        return;
      }
      current.disconnect(id, Date.now(), true);
      this.publish(current);
    }
    this.recent.delete(id);
    if (mode === "leave") {
      this.waiting.delete(id);
      this.refresh();
      return;
    }
    if (this.waiting.has(id)) {
      s.emit("problem", "Already waiting.");
      return;
    }
    if (mode === "create") {
      let code = "";
      do {
        code = Array.from(
          { length: 4 },
          () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[randomInt(32)],
        ).join("");
      } while ([...this.waiting.values()].includes(code));
      this.waiting.set(id, code);
      this.refresh();
      return;
    }
    if (mode !== "random" && mode !== "join") {
      s.emit("problem", "Invalid action.");
      return;
    }
    const code = mode === "random" ? "" : data.code;
    const candidates = [...this.waiting].filter(([, v]) => v === code);
    if (mode === "join" && (!code || !candidates.length)) {
      s.emit("problem", "Room code not found.");
      return;
    }
    if (!candidates.length) {
      this.waiting.set(id, "");
      this.refresh();
      return;
    }
    const [rival] = candidates[randomInt(candidates.length)];
    const other = this.clients.get(rival)!;
    this.waiting.delete(rival);
    // Only the server assigns room membership. No client-supplied match ID is trusted.
    const g = new Game(
      [other.data.player, s.data.player],
      (event, value) => {
        this.io.to(g.matchId).emit(event, value);
      },
      (game, entry) => this.db.record(game, entry),
    );
    this.games.set(g.matchId, g);
    for (const client of [other, s]) {
      this.active.set(client.data.player.id, g);
      client.join(g.matchId);
    }
    g.start(Date.now());
    this.publish(g);
    this.refresh();
  }
  @SubscribeMessage("submitGuess") guess(s: Socket, data: Submission) {
    const now = Date.now(),
      id = s.data.player.id,
      g = this.active.get(id);
    if (!g || this.clients.get(id) !== s || !s.rooms.has(g.matchId)) {
      s.emit("problem", "No active match.");
      return;
    }
    const previous = g.guesses.size;
    s.emit("feedback", g.submit(id, data, now));
    if (previous !== g.guesses.size) this.publish(g);
  }
  private publish(g: Game) {
    const state = g.view(Date.now());
    this.io.to(g.matchId).emit("state", state);
    if (g.phase !== "finished" || !this.games.delete(g.matchId)) return;
    if (g.winner) this.sessions.credit(g.winner);
    for (const p of g.players) {
      this.active.delete(p.id);
      const s = this.clients.get(p.id);
      s?.leave(g.matchId);
      if (s) s.emit("profile", s.data.player);
      this.recent.set(p.id, { state, expires: Date.now() + 60000 });
    }
  }
}
