import { PrismaClient } from "@prisma/client";
import { Telegraf } from "telegraf";
import { cfg } from "../../config";
import { encryptMaybe } from "../../utils/crypto";
const prisma = new PrismaClient();

function guard(ctx: any) {
  const id = ctx.from?.id as number | undefined;
  return id && cfg.adminIds.includes(id);
}

type Row = {
  serviceSlug: string;
  plan?: string;
  duration?: string;
  username?: string;
  password?: string;
  token?: string;
  source?: string;
};

function parseCSV(text: string): Row[] {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length === 0) return [];
  const header = lines[0].split(",").map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const cells = line.split(",").map((c) => c.trim());
    const row: any = {};
    header.forEach((h, i) => (row[h] = cells[i]));
    return row as Row;
  });
}

export function setupAdmin(bot: Telegraf) {
  bot.command("stats", async (ctx) => {
    if (!guard(ctx)) return;
    const [users, issues, accounts] = await Promise.all([
      prisma.user.count(),
      prisma.historyIssue.count(),
      prisma.account.groupBy({ by: ["status"], _count: { _all: true } }),
    ]);
    await ctx.reply(`users: ${users}\nissues: ${issues}\naccounts: ${JSON.stringify(accounts)}`);
  });

  // Один JSON-объект
  bot.command("add_account", async (ctx) => {
    if (!guard(ctx)) return;
    const payload = ctx.message.text?.split(/\s+/).slice(1).join(" ");
    if (!payload) return ctx.reply("Пришлите JSON после команды");
    try {
      const a = JSON.parse(payload) as Row;
      const svc = await prisma.service.findUnique({ where: { slug: a.serviceSlug } });
      if (!svc) return ctx.reply("Неизвестный сервис");
      await prisma.account.create({
        data: {
          serviceId: svc.id,
          plan: a.plan,
          duration: a.duration,
          username: encryptMaybe(a.username),
          password: encryptMaybe(a.password),
          token: encryptMaybe(a.token),
          source: a.source ?? "admin_json",
        },
      });
      await ctx.reply("Добавлено");
    } catch (e: any) {
      await ctx.reply("Ошибка JSON: " + e.message);
    }
  });

  // Множественная загрузка: JSON-массив ИЛИ CSV
  bot.command("add_accounts", async (ctx) => {
    if (!guard(ctx)) return;
    const payload = ctx.message.text?.split(/\s+/).slice(1).join(" ");
    if (!payload) {
      return ctx.reply(
        "Форматы:\n" +
          "1) JSON-массив: [/add_accounts] [ [ {..}, {..} ] ]\n" +
          "2) CSV: первая строка — заголовки (serviceSlug,plan,duration,username,password,token,source)\n" +
          "Пример CSV:\nserviceSlug,plan,duration,username,password,token,source\nnetflix,premium,1M,u1,p1,t1,import"
      );
    }

    let rows: Row[] = [];
    try {
      if (payload.trim().startsWith("[")) {
        rows = JSON.parse(payload) as Row[];
      } else {
        rows = parseCSV(payload);
      }
    } catch (e: any) {
      return ctx.reply("Ошибка парсинга: " + e.message);
    }

    if (rows.length === 0) return ctx.reply("Пустой список");

    let ok = 0;
    for (const r of rows) {
      const svc = await prisma.service.findUnique({ where: { slug: r.serviceSlug } });
      if (!svc) continue;
      await prisma.account.create({
        data: {
          serviceId: svc.id,
          plan: r.plan,
          duration: r.duration,
          username: encryptMaybe(r.username),
          password: encryptMaybe(r.password),
          token: encryptMaybe(r.token),
          source: r.source ?? "admin_import",
        },
      });
      ok++;
    }

    await ctx.reply(`Импортировано: ${ok} из ${rows.length}`);
  });

  bot.command("users", async (ctx) => {
    if (!guard(ctx)) return;
    const u = await prisma.user.findMany({ take: 20, orderBy: { createdAt: "desc" } });
    await ctx.reply("Первые пользователи:\n" + u.map((x) => `• ${x.telegramId} @${x.username ?? "-"}`).join("\n"));
  });
}
