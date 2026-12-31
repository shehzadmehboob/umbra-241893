import "reflect-metadata";
import { Module, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { NextFunction, Response, static as files } from "express";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { ConsoleController, PublicController } from "./http/controllers";
import { ErrorShape } from "./http/errors";
import { Call, SessionGuard } from "./http/session";
import { db } from "./persistence/database";
import { Ledger } from "./persistence/ledger";
import { closeCache, connectCache } from "./platform/cache";
import { latency } from "./platform/metrics";
import { instance, release } from "./platform/runtime";
@Module({
  controllers: [PublicController, ConsoleController],
  providers: [SessionGuard, Ledger],
})
class App {}
function trace(req: Call, res: Response, next: NextFunction) {
  req.request = randomUUID();
  const stop = latency.startTimer();
  res.setHeader("X-Request-Id", req.request);
  res.setHeader("X-Node", instance);
  res.setHeader("X-Release", release);
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.path.startsWith("/api")) res.setHeader("Cache-Control", "no-store");
  res.on("finish", () => {
    const seconds = stop({
      method: req.method,
      route: String(req.route?.path ?? "static"),
      status: String(res.statusCode),
    });
    if (req.path === "/metrics" || req.path === "/health") return;
    // Never log headers or bodies: they carry passwords and bearer tokens.
    console.log(
      JSON.stringify({
        at: new Date().toISOString(),
        request: req.request,
        node: instance,
        release,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        seconds,
        actor: req.actor,
        ...res.locals,
      }),
    );
  });
  next();
}
async function main() {
  await db.initialize();
  connectCache();
  const app = await NestFactory.create<NestExpressApplication>(App, {
    logger: ["error", "warn"],
  });
  app.disable("x-powered-by");
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.useGlobalFilters(new ErrorShape());
  app.use(trace);
  app.use(files("public", { index: false }));
  // Shared links such as /c/meridian/reconstruct?at=4 open the console.
  app.use((req: Call, res: Response, next: NextFunction) =>
    req.method === "GET" && /^\/($|login$|c\/)/.test(req.path)
      ? res.sendFile(resolve("public/index.html"))
      : next(),
  );
  await app.listen(
    Number(process.env.PORT || 3000),
    process.env.HOST || "127.0.0.1",
  );
  console.log(JSON.stringify({ event: "ready", node: instance, release }));
  const stop = async () => {
    await app.close();
    closeCache();
    await db.destroy().catch(() => undefined);
    process.exit(0);
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}
main().catch((e) => {
  console.error(JSON.stringify({ event: "startup-refused", why: e.message }));
  process.exit(1);
});
