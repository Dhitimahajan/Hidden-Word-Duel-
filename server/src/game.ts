import { randomInt, randomUUID } from "node:crypto";
import {
  BREAK,
  GRACE,
  TARGET,
  TICK,
  type State,
  type Player,
  type Submission,
  type Result,
} from "../../shared/duel";
import { choose } from "./dictionary";
export type Entry = {
  playerId: string;
  guess: string;
  isCorrect: boolean;
  timestamp: Date;
  tick: number;
  roundId: string;
};
export type Emit = (event: string, payload: unknown) => void;
export class Game {
  readonly matchId = randomUUID();
  scores = [0, 0];
  history: Result[] = [];
  phase: State["phase"] = "playing";
  winner: string | null = null;
  roundId = "";
  currentWord = "";
  revealedTiles: boolean[] = [];
  tick = 0;
  deadline = 0;
  roundNumber = 0;
  guesses = new Map<string, Entry>();
  offline = new Map<string, number>();
  private remaining = 0;
  private correct?: Entry;
  constructor(
    readonly players: Player[],
    private emit: Emit,
    private save: (game: Game, entry?: Entry) => void,
    private dictionary = choose,
  ) {}
  start(now: number) {
    this.currentWord = this.dictionary(this.currentWord);
    this.roundId = randomUUID();
    this.roundNumber++;
    this.phase = "playing";
    this.revealedTiles = Array(this.currentWord.length).fill(false);
    this.tick = 0;
    this.emit("startRound", {
      wordLength: this.currentWord.length,
      roundId: this.roundId,
    });
    this.begin(now);
  }
  private begin(now: number) {
    this.tick++;
    this.deadline = now + TICK;
    this.guesses.clear();
    this.emit("tickStart", {
      roundId: this.roundId,
      tick: this.tick,
      deadline: this.deadline,
      unrevealed: this.revealedTiles.flatMap((v, i) => (v ? [] : [i])),
    });
    this.save(this);
  }
  // Only this projection is sent to browsers. No opponent guesses or active word.
  view(now: number): State {
    const {
      players,
      matchId,
      scores,
      roundNumber,
      roundId,
      tick,
      phase,
      history,
      winner,
    } = this;
    return {
      players,
      matchId,
      scores,
      roundNumber,
      roundId,
      tick,
      phase,
      history,
      winner,
      deadline: this.offline.size
        ? Math.min(...this.offline.values())
        : this.deadline,
      serverNow: now,
      tiles: this.revealedTiles.map((v, i) =>
        v || phase !== "playing" ? this.currentWord[i] : "",
      ),
      locked: [...this.guesses.keys()],
      offline: [...this.offline.keys()],
    };
  }
  submit(id: string, data: Submission, now: number) {
    if (!data || id !== data.playerId || !this.players.some((p) => p.id === id))
      return "Unauthorized player.";
    if (data.roundId !== this.roundId) return "Invalid round.";
    if (
      this.phase !== "playing" ||
      this.offline.size ||
      now >= this.deadline ||
      data.tick !== this.tick ||
      (this.correct && now > this.correct.timestamp.getTime())
    )
      return "Late submission: tick closed.";
    if (this.guesses.has(id)) return "Already guessed this tick.";
    const guess =
      typeof data.guessText === "string"
        ? data.guessText.trim().toUpperCase()
        : "";
    if (
      !Number.isFinite(data.timestamp) ||
      !/^[A-Z]+$/.test(guess) ||
      guess.length !== this.currentWord.length
    )
      return "Enter a full word.";
    // Reserve the slot synchronously before scheduling any database work.
    const entry = {
      playerId: id,
      guess,
      tick: this.tick,
      roundId: this.roundId,
      isCorrect: guess === this.currentWord,
      timestamp: new Date(now),
    };
    this.guesses.set(id, entry);
    this.save(this, entry);
    if (entry.isCorrect && !this.correct) this.correct = entry;
    if (this.correct && this.guesses.size === 2) {
      const draw = [...this.guesses.values()].every((e) => e.isCorrect);
      this.end(
        now,
        draw ? null : this.correct.playerId,
        draw ? "draw" : "correct",
      );
    }
    return entry.isCorrect ? "Correct!" : "Not the word. Try again next tick.";
  }
  // One scheduler drives every room. A pending hit closes admission after its exact millisecond.
  advance(now: number) {
    if (this.phase === "finished") return;
    if (this.offline.size) {
      if (this.offline.size === 1 && now >= Math.min(...this.offline.values()))
        this.forfeit(now);
      else if (
        this.offline.size === 2 &&
        now >= Math.max(...this.offline.values())
      )
        this.forfeit(now);
      return;
    }
    if (this.correct && now > this.correct.timestamp.getTime())
      return this.end(now, this.correct.playerId, "correct");
    if (now < this.deadline) return;
    if (this.phase === "result")
      return Math.max(...this.scores) >= TARGET
        ? this.finish(this.history.at(-1)!.winner)
        : this.start(now);
    this.emit("tickEnd", { tick: this.tick, roundId: this.roundId });
    // Sample positions so equal letters remain independently hidden.
    const hidden = this.revealedTiles.flatMap((v, i) => (v ? [] : [i]));
    const index = hidden[randomInt(hidden.length)];
    this.revealedTiles[index] = true;
    this.emit("revealTile", { index, letter: this.currentWord[index] });
    if (hidden.length === 1) this.end(now, null, "revealed");
    else this.begin(this.deadline);
  }
  private end(now: number, winner: string | null, reason: Result["reason"]) {
    if (reason !== "revealed")
      this.emit("tickEnd", { tick: this.tick, roundId: this.roundId });
    this.correct = undefined;
    if (winner) this.scores[this.players.findIndex((p) => p.id === winner)]++;
    this.history.push({ word: this.currentWord, winner, reason });
    this.phase = "result";
    this.deadline = now + BREAK;
    this.emit("roundEnd", {
      winner,
      revealedWord: this.currentWord,
      scores: this.scores,
      reason,
    });
    this.save(this);
  }
  private finish(winner: string | null) {
    this.phase = "finished";
    this.winner = winner;
    this.offline.clear();
    this.emit("matchEnd", { winner, finalScores: this.scores });
    this.save(this);
  }
  disconnect(id: string, now: number, leave = false) {
    // Resolve due deadlines before a second disconnect can change the outcome.
    this.advance(now);
    if (this.phase === "finished" || this.offline.has(id)) return;
    if (this.correct) this.end(now, this.correct.playerId, "correct");
    if (Math.max(...this.scores) >= TARGET)
      return this.finish(this.history.at(-1)!.winner);
    // Freeze once, even if both players lose connectivity.
    if (!this.offline.size) this.remaining = Math.max(0, this.deadline - now);
    this.offline.set(id, now + GRACE);
    if (leave) this.forfeit(now);
  }
  reconnect(id: string, now: number) {
    this.advance(now);
    if (this.offline.size === 2 && now >= (this.offline.get(id) ?? Infinity))
      return;
    if (this.offline.delete(id) && !this.offline.size)
      this.deadline = now + this.remaining;
    this.advance(now);
  }
  private forfeit(now: number) {
    const winner =
      this.players.find((p) => !this.offline.has(p.id))?.id ?? null;
    if (this.phase === "playing")
      this.end(now, null, winner ? "forfeit" : "abandoned");
    this.finish(winner);
  }
}
