import { Telegraf, Context } from "telegraf";
import { replyMenu, inlineTerms } from "../keyboards";
import { PrismaClient } from "@prisma/client";
import { cfg } from "../../config";
const prisma = new PrismaClient();

async function ensureUser(ctx: Context) {
  const tgId = BigInt(ctx.from!.id);
  return prisma.user.upsert({
    where: { telegramId: tgId },
    update: { username: ctx.from?.username ?? null },
    create: { telegramId: tgId, username: ctx.from?.username ?? null }
  });
}

export function setupStart(bot: Telegraf) {
  bot.start(async (ctx: Context) => {
    await ensureUser(ctx);
    const msg = "Привет! Перед использованием ознакомьтесь с пользовательским соглашением.";
    await ctx.reply(msg, inlineTerms());
  });

  // Кнопка "Ознакомлен(-а)"
  bot.action("terms_confirm", async (ctx) => {
    const tgId = BigInt(ctx.from!.id);
    await prisma.user.update({ where: { telegramId: tgId }, data: { confirmedTerms: true } });
    await ctx.editMessageText("Спасибо! Условия приняты ✅");
    await ctx.reply("Главное меню:", replyMenu());
    await ctx.answerCbQuery("Условия подтверждены");
  });

  // Кнопка помощи (reply-кнопка)
  bot.hears("📖 Инструкция / Помощь", async (ctx) => {
    if (cfg.helpUrl) {
      await ctx.reply(`Инструкция: ${cfg.helpUrl}`);
    } else {
      await ctx.reply("Инструкция пока недоступна.");
    }
  });

  // Сброс (для тестов)
  bot.command("termsreset", async (ctx) => {
    const tgId = BigInt(ctx.from!.id);
    await prisma.user.update({ where: { telegramId: tgId }, data: { confirmedTerms: false } }).catch(() => null);
    await ctx.reply("Флаг подтверждения условий сброшен.", inlineTerms());
  });
}
