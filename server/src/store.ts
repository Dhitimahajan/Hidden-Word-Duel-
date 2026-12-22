import { Injectable } from "@nestjs/common";
import { PrismaClient, Status } from "@prisma/client";
import type { Game, Entry } from "./game";

@Injectable()
export class Store extends PrismaClient {
  private pending = new Map<string, Promise<void>>();
  // Snapshot mutable state now. Serialize writes per match so a slow retry cannot overwrite newer scores.
  record(g: Game, entry?: Entry) {
    const {
      matchId: id,
      roundId,
      roundNumber,
      currentWord: word,
      winner: winnerId,
    } = g;
    const [score1, score2] = g.scores;
    const [player1Id, player2Id] = g.players.map((p) => p.id);
    const status: Status =
      g.phase !== "finished" ? "ongoing" : winnerId ? "completed" : "abandoned";
    const result = g.history[roundNumber - 1];
    const revealedTiles = g.revealedTiles.slice();
    const now = new Date();
    const write = async () => {
      if (entry) {
        await this.guess.createMany({ data: [entry], skipDuplicates: true });
        return;
      }
      await this.$transaction(async (tx) => {
        await tx.match.upsert({
          where: { id },
          create: { id, player1Id, player2Id },
          update: {},
        });
        // Claim the ongoing row exactly once, including after a lost transaction response.
        const changed = await tx.match.updateMany({
          where: { id, status: "ongoing" },
          data: { score1, score2, status, winnerId },
        });
        if (!changed.count) return;
        await tx.round.upsert({
          where: { id: roundId },
          create: {
            id: roundId,
            matchId: id,
            word,
            roundNumber,
            revealedTiles,
            createdAt: now,
          },
          update: { revealedTiles },
        });
        if (result)
          await tx.round.updateMany({
            where: { id: roundId, endedAt: null },
            data: { endedAt: now, winnerId: result.winner },
          });
        if (winnerId)
          await tx.player.update({
            where: { id: winnerId },
            data: { totalWins: { increment: 1 } },
          });
      });
    };
    const next = (this.pending.get(id) ?? Promise.resolve()).then(async () => {
      for (let delay = 250; ; delay = Math.min(10000, delay * 2)) {
        try {
          await write();
          return;
        } catch {
          console.warn("Retrying game write", id);
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
      }
    });
    this.pending.set(id, next);
    void next.then(() => {
      if (this.pending.get(id) === next) this.pending.delete(id);
    });
  }
}
