import { PrismaClient } from "@prisma/client";
import { Telegraf } from "telegraf";
import { redis, limitKey } from "../../utils/redis";
import { serviceBySlug, tryIssue } from "../../domain/issuance";

const prisma = new PrismaClient();

export function setupPromocode(bot: Telegraf) {
  bot.hears("🎟 Промокод", (ctx) =>
    ctx.reply("Введите промокод одним сообщением")
  );

  bot.on("text", async (ctx, next) => {
    const code = ctx.message.text?.trim();
    if (!code || code.length < 4) return next();

    const promo = await prisma.promocode.findUnique({ where: { code } });
    if (!promo) return next();

    if (promo.expiresAt && promo.expiresAt < new Date()) return ctx.reply("Промокод истёк");
    if (promo.usedBy) return ctx.reply("Промокод уже использован");

    const tgId = BigInt(ctx.from!.id);

    if (promo.action === "remove_limit") {
      const serviceSlug = (promo.payload as any)?.serviceSlug as string | undefined;
      if (!serviceSlug) return ctx.reply("Повреждённый промокод");
      await redis.del(limitKey(Number(tgId), serviceSlug));
      await prisma.promocode.update({ where: { code }, data: { usedBy: tgId } });
      return ctx.reply("Лимит снят ✅");
    }

    await prisma.promocode.update({ where: { code }, data: { usedBy: tgId } });
    await prisma.promocodeUsage.create({
      data: { code, telegramId: tgId, payload: promo.payload as any }
    });


    if (promo.action === "once_issue") {
      // payload: { serviceSlug }
      const serviceSlug = (promo.payload as any)?.serviceSlug as string | undefined;
      if (!serviceSlug) return ctx.reply("Повреждённый промокод");
      const svc = await serviceBySlug(serviceSlug);
      if (!svc) return ctx.reply("Неизвестный сервис");

      // разовая выдача — игнорируем текущий лимит, но после выдачи лимит поставится обычный
      const res = await tryIssue(tgId, svc.id, { bypassLimit: true });
      if (!res.ok) return ctx.reply(res.reason);

      await prisma.promocode.update({ where: { code }, data: { usedBy: tgId } });

      const a = res.account;
      const lines = [
        `ID: ${a.id}`,
        `LOGIN: ${a.username ?? "-"}`,
        `PASS: ${a.password ?? "-"}`,
        `TOKEN: ${a.token ?? "-"}`,
        `ISSUED: ${new Date(a.issuedAt!).toISOString()} (UTC)`,
        `Contact manager: ${process.env.MANAGER_USERNAME}`,
      ].join("\n");

      return ctx.replyWithMarkdownV2(`*Выдача по промокоду* 🎟\n\n\`\`\`\n${lines}\n\`\`\``);
    }

    await prisma.promocode.update({ where: { code }, data: { usedBy: tgId } });
    await prisma.promocodeUsage.create({
      data: { code, telegramId: tgId, payload: promo.payload as any }
    });


    if (promo.action === "unlock_service") {
      // payload: { serviceSlug, hours? }
      const payload = (promo.payload as any) ?? {};
      const serviceSlug = payload.serviceSlug as string | undefined;
      const hours = Number(payload.hours ?? 24);
      if (!serviceSlug) return ctx.reply("Повреждённый промокод");

      // флаг «разблокировки» на время — сейчас не используется в ГАРДах, но можно задействовать дальше
      await redis.setex(`unlock:${tgId}:${serviceSlug}`, hours * 3600, "1");
      await prisma.promocode.update({ where: { code }, data: { usedBy: tgId } });

      return ctx.reply(`Сервис ${serviceSlug} разблокирован на ${hours} ч ✅`);
    }

    await prisma.promocode.update({ where: { code }, data: { usedBy: tgId } });
    await prisma.promocodeUsage.create({
      data: { code, telegramId: tgId, payload: promo.payload as any }
    });


    return ctx.reply("Неизвестный тип промокода");
  });
}
