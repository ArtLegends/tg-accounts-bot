import { PrismaClient } from "@prisma/client";
import type { Context, MiddlewareFn } from "telegraf";
const prisma = new PrismaClient();

const ALLOW_LIST = new Set([
  "message",      // нужно, но отфильтруем внутри
  "callback_query"
]);

export const guardTerms: MiddlewareFn<Context> = async (ctx, next) => {
  // Разрешаем /start, terms_* и системные апдейты
  const isStart = "text" in (ctx.message ?? {}) && (ctx.message as any).text?.startsWith("/start");
  const cbData = (ctx as any).callbackQuery?.data as string | undefined;
  const isTermsAction = cbData?.startsWith("terms_");

  if (isStart || isTermsAction) return next();

  // Только после подтверждения условий
  const tgId = ctx.from?.id;
  if (!tgId) return next();

  const user = await prisma.user.findUnique({ where: { telegramId: BigInt(tgId) } });
  if (!user?.confirmedTerms) {
    // Покажем инлайн с подтверждением
    await ctx.reply("Нужно подтвердить условия.", {
      reply_markup: {
        inline_keyboard: [
          [{ text: "✅ Подтвердить условия", callback_data: "terms_confirm" }],
          [{ text: "🔗 Проверить подписку", callback_data: "terms_check" }]
        ]
      }
    });
    return;
  }

  return next();
};
