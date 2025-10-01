import { PrismaClient, HistoryIssue } from "@prisma/client";
import { Telegraf } from "telegraf";
const prisma = new PrismaClient();

export function setupProfile(bot: Telegraf) {
  bot.hears("👤 Профиль", async (ctx) => {
    const tgId = BigInt(ctx.from!.id);
    const user = await prisma.user.upsert({
      where: { telegramId: tgId },
      update: {},
      create: { telegramId: tgId, username: ctx.from!.username ?? null }
    });

    const lastPerService = await prisma.historyIssue.groupBy({
      by: ["serviceId"],
      where: { telegramId: tgId },
      _max: { issuedAt: true }
    });

    const lines = [
      `Telegram ID: ${user.telegramId}`,
      `Username: @${ctx.from!.username ?? "-"}`,
      "Последние выдачи:",
      ...lastPerService.map((g: { serviceId: number; _max: { issuedAt: Date | null } }) =>
        `- ${g.serviceId}: ${g._max.issuedAt?.toISOString()}`)
    ];

    await ctx.reply(lines.join("\n"));
  });
}
