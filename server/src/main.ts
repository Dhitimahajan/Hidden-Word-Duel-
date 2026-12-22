import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Accounts, Sessions } from "./auth";
import { Store } from "./store";
import { DuelGateway } from "./gateway";
@Module({ controllers: [Accounts], providers: [Store, Sessions, DuelGateway] })
class DuelModule {}
async function start() {
  const app = await NestFactory.create(DuelModule);
  app.enableCors({ origin: process.env.WEB_ORIGIN });
  await app.get(Store).$connect();
  await app.listen(Number(process.env.PORT) || 3001, "127.0.0.1");
}
void start();
