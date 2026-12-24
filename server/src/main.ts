import "reflect-metadata";
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { resolve } from "node:path";
import { existsSync } from "node:fs";
import { Accounts, Sessions } from "./auth";
import { Store } from "./store";
import { DuelGateway } from "./gateway";
@Controller()
class Health {
  constructor(private db: Store) {}

  @Get("health")
  async check() {
    await this.db.$queryRaw`SELECT 1`;
    return { ok: true };
  }
}
@Module({
  controllers: [Accounts, Health],
  providers: [Store, Sessions, DuelGateway],
})
class DuelModule {}
async function start() {
  const app = await NestFactory.create<NestExpressApplication>(DuelModule);
  const combined = process.env.DUEL_COMBINED === "1";
  const origin = process.env.WEB_ORIGIN || process.env.RENDER_EXTERNAL_URL;
  if (!origin || new URL(origin).origin !== origin)
    throw new Error("Set WEB_ORIGIN to the public frontend origin");
  process.env.WEB_ORIGIN = origin;
  if (combined) {
    const assets = resolve(__dirname, "../../../../web/out");
    if (!existsSync(resolve(assets, "index.html")))
      throw new Error(
        "Build the Next.js export before starting the combined server",
      );
    app.useStaticAssets(assets);
  }
  // Accept only the nearest proxy hop on a managed Render web service.
  if (process.env.RENDER === "true") app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.enableCors({ origin: process.env.WEB_ORIGIN });
  await app.get(Store).$connect();
  await app.listen(
    Number(process.env.PORT) || 3001,
    process.env.BIND_HOST || "127.0.0.1",
  );
}
void start();
