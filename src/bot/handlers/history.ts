import { PrismaClient } from "@prisma/client";
import { Telegraf } from "telegraf";
import { formatRemaining } from "../../utils/datetime";
const prisma = new PrismaClient();

export function setupHistory(bot: Telegraf) {
  bot.hears("📜 История", async (ctx) => {
    const tgId = BigInt(ctx.from!.id);
    const items = await prisma.historyIssue.findMany({
      where: { telegramId: tgId },
      orderBy: { issuedAt: "desc" },
      take: 20,
      include: { account: true, service: true }
    });
    if (!items.length) return ctx.reply("История пуста");

    const text = items.map((i, n) => {
      const remain = i.account?.expiresAt ? formatRemaining(i.account.expiresAt) : "-";
      return `${n + 1}) ${i.service.name} – ${i.issuedAt.toISOString()} – status: issued – осталось: ${remain}`;
    }).join("\n");

    await ctx.reply(text);
  });
}
