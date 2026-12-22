export type Player = { id: string; username: string; totalWins: number };
export type Submission = {
  playerId: string;
  roundId: string;
  tick: number;
  guessText: string;
  timestamp: number;
};
export type Result = {
  word: string;
  winner: string | null;
  reason: "correct" | "draw" | "revealed" | "forfeit" | "abandoned";
};
export type State = {
  matchId: string;
  players: Player[];
  scores: number[];
  roundId: string;
  roundNumber: number;
  tick: number;
  deadline: number;
  serverNow: number;
  tiles: string[];
  locked: string[];
  offline: string[];
  history: Result[];
  phase: "playing" | "result" | "finished";
  winner: string | null;
};
export type Lobby = {
  code?: string;
  waiting?: boolean;
  online: number;
  queued: number;
};
export type Mode = "random" | "create" | "join" | "leave";
export const TICK = 5000,
  BREAK = 4000,
  GRACE = 10000,
  TARGET = 3;
