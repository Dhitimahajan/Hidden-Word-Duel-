import {
  Body,
  Controller,
  Post,
  Injectable,
  BadRequestException,
  UnauthorizedException,
  ConflictException,
  HttpException,
  Ip,
} from "@nestjs/common";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { Prisma } from "@prisma/client";
import { Store } from "./store";
import type { Player } from "../../shared/duel";
type Credentials = { username: string; password: string };
function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 },
      (e, key) => (e ? reject(e) : resolve(key)),
    ),
  );
}
@Injectable()
export class Sessions {
  private tokens = new Map<string, { player: Player; expires: number }>();
  issue(player: Player) {
    const token = randomBytes(32).toString("hex");
    this.tokens.set(token, { player, expires: Date.now() + 86400000 });
    return { token };
  }
  get(token: string) {
    const session = this.tokens.get(token);
    if (session && session.expires > Date.now()) return session.player;
  }
  remaining(token: string) {
    return Math.max(0, (this.tokens.get(token)?.expires ?? 0) - Date.now());
  }
  revoke(token: string) {
    this.tokens.delete(token);
  }
  clean() {
    for (const token of this.tokens.keys())
      if (!this.get(token)) this.revoke(token);
  }
  credit(id: string) {
    for (const s of this.tokens.values())
      if (s.player.id === id) s.player.totalWins++;
  }
}
@Controller()
export class Accounts {
  constructor(
    private db: Store,
    private sessions: Sessions,
  ) {}
  private attempts = new Map<string, { until: number; count: number }>();
  private active = 0;
  @Post("signup") signup(@Body() body: Credentials, @Ip() ip: string) {
    return this.authenticate(body, ip, true);
  }
  @Post("login") login(@Body() body: Credentials, @Ip() ip: string) {
    return this.authenticate(body, ip, false);
  }
  private async authenticate(body: Credentials, ip: string, signup: boolean) {
    const now = Date.now();
    for (const [key, v] of this.attempts)
      if (v.until <= now) this.attempts.delete(key);
    const bucket = this.attempts.get(ip) ?? { until: now + 60000, count: 0 };
    this.attempts.set(ip, bucket);
    // Each concurrent scrypt call needs about 128 MiB. Leave headroom for Nest
    // and Prisma on a small demo instance.
    if (
      ++bucket.count > 30 ||
      this.active >= (process.env.DUEL_COMBINED === "1" ? 2 : 4)
    )
      throw new HttpException("Please try again shortly.", 429);
    const username =
      typeof body?.username === "string"
        ? body.username.trim().toLowerCase()
        : "";
    const password = body?.password;
    if (
      !/^[a-z0-9_]{3,18}$/.test(username) ||
      typeof password !== "string" ||
      password.length < 8 ||
      password.length > 128
    )
      throw new BadRequestException(
        "Use 3–18 letters, digits or underscores and an 8–128 character password.",
      );
    this.active++;
    try {
      const existing = signup
        ? null
        : await this.db.player.findUnique({ where: { username } });
      const [salt, hash] = existing?.passwordHash.split(":") ?? [
        randomBytes(16).toString("hex"),
      ];
      const key = await derive(password, salt);
      const player = signup
        ? await this.db.player.create({
            data: { username, passwordHash: salt + ":" + key.toString("hex") },
          })
        : existing;
      if (
        !player ||
        (!signup && !timingSafeEqual(key, Buffer.from(hash, "hex")))
      )
        throw new UnauthorizedException("Incorrect username or password.");
      return this.sessions.issue({
        id: player.id,
        username,
        totalWins: player.totalWins,
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === "P2002"
      )
        throw new ConflictException("This username is taken. Try another.");
      if (e instanceof HttpException) throw e;
      throw new HttpException("Database unavailable. Please retry.", 503);
    } finally {
      this.active--;
    }
  }
}
