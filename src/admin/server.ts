import Fastify from "fastify";
import formbody from "@fastify/formbody";
import { PrismaClient } from "@prisma/client";
import { cfg } from "../config";

const prisma = new PrismaClient();

function adminEnabled() {
  return process.env.ADMIN_HTTP_ENABLED === "true";
}
function checkAuth(req: any) {
  const t = process.env.ADMIN_HTTP_TOKEN ?? "";
  const header = (req.headers["x-admin-token"] as string) || (req.query?.token as string) || "";
  return t && header === t;
}

export async function startAdminServer() {
  if (!adminEnabled()) return;

  const app = Fastify({ logger: false });
  app.register(formbody);

  app.addHook("onRequest", async (req, reply) => {
    if (!checkAuth(req)) {
      reply.code(401).send({ ok: false, error: "unauthorized" });
    }
  });

  app.get("/health", async () => ({ ok: true }));

  app.get("/stats", async () => {
    const [users, issues, accounts, byService] = await Promise.all([
      prisma.user.count(),
      prisma.historyIssue.count(),
      prisma.account.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.account.groupBy({
        by: ["serviceId", "status"],
        _count: { _all: true },
      }),
    ]);
    return { ok: true, users, issues, accounts, byService };
  });

  // список сервисов
  app.get("/services", async () => {
    const services = await prisma.service.findMany({ orderBy: { id: "asc" } });
    return { ok: true, services };
  });

  // история по пользователю: /history?telegram_id=123
  app.get("/history", async (req: any) => {
    const telegramId = BigInt(req.query.telegram_id);
    const rows = await prisma.historyIssue.findMany({
      where: { telegramId },
      orderBy: { issuedAt: "desc" },
      take: 100,
    });
    return { ok: true, rows };
  });

  // добавление промокода
  app.post("/promocodes", async (req: any) => {
    const { code, action, payload, expiresAt } = req.body || {};
    if (!code || !action) return { ok: false, error: "code/action required" };
    await prisma.promocode.create({
      data: {
        code,
        action,
        payload: payload ?? null,
        expiresAt: expiresAt ? new Date(expiresAt) : null,
      },
    });
    return { ok: true };
  });

  type Row = {
    serviceSlug: string;
    plan?: string;
    duration?: string;
    username?: string;
    password?: string;
    token?: string;
    source?: string;
  };

  // множественный импорт аккаунтов (JSON-массив)
  app.post("/accounts", async (req: any) => {
    const rows = req.body as Row[];
    if (!Array.isArray(rows) || rows.length === 0) {
      return { ok: false, error: "expect JSON array" };
    }
    let ok = 0;
    for (const r of rows) {
      const svc = await prisma.service.findUnique({ where: { slug: r.serviceSlug } });
      if (!svc) continue;
      await prisma.account.create({
        data: {
          serviceId: svc.id,
          plan: r.plan,
          duration: r.duration,
          username: r.username,
          password: r.password,
          token: r.token,
          source: r.source ?? "http_import",
        },
      });
      ok++;
    }
    return { ok: true, imported: ok, total: rows.length };
  });

  const port = Number(process.env.ADMIN_HTTP_PORT ?? 8787);
  await app.listen({ port, host: "127.0.0.1" });
  // eslint-disable-next-line no-console
  console.log(`[admin] listening on http://127.0.0.1:${port}`);
}
