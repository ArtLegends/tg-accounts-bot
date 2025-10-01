import { Telegraf } from "telegraf";
import { inlineServicesPage, inlineAccountsPage, inlineConfirm, inlineAfterIssue } from "../keyboards";
import { listServices, serviceById, tryIssue, listAccounts, tryIssueSpecific, formatIssueBlock } from "../../domain/issuance";
import { PrismaClient } from "@prisma/client";
import { decryptMaybe } from "../../utils/crypto";
const prisma = new PrismaClient();

export function setupServices(bot: Telegraf) {
  const openPage = async (ctx: any, page = 1, q?: string) => {
    const u = await prisma.user.findUnique({ where: { telegramId: BigInt(ctx.from.id) } });
    if (!u?.confirmedTerms) return ctx.reply("Сначала подтвердите условия: /start");
    const { items, total } = await listServices(page, q);
    await ctx.reply(q ? `Результаты поиска: "${q}"` : "Выберите сервис:", inlineServicesPage(items, page, total));
  };

  bot.hears("📂 Получить данные", (ctx) => openPage(ctx, 1));
  bot.hears(/^поиск\s+(.+)/i, (ctx) => openPage(ctx, 1, (ctx.match as RegExpMatchArray)[1]));

  // пагинация сервисов
  bot.action(/svc_page:(\d+)/, async (ctx) => {
    const page = Number((ctx.match as RegExpMatchArray)[1]);
    const { items, total } = await listServices(page);
    await ctx.editMessageReplyMarkup(inlineServicesPage(items, page, total).reply_markup);
    await ctx.answerCbQuery(`Стр. ${page}`);
  });

  // выбор сервиса → показываем "меню логов" (аккаунты) постранично
  bot.action(/svc_pick:(\d+)/, async (ctx) => {
    const serviceId = Number((ctx.match as RegExpMatchArray)[1]);
    const svc = await serviceById(serviceId);
    if (!svc) return ctx.answerCbQuery("Нет такого сервиса", { show_alert: true });

    const { items, total } = await listAccounts(serviceId, 1);
    const header = `Сервис: ${svc.name}\nВыберите лог (страница 1):`;
    await ctx.reply(header, inlineAccountsPage(serviceId, items, 1, total));
    await ctx.answerCbQuery();
  });

  // страницы аккаунтов
  bot.action(/acc_page:(\d+):(\d+)/, async (ctx) => {
    const serviceId = Number((ctx.match as RegExpMatchArray)[1]);
    const page = Number((ctx.match as RegExpMatchArray)[2]);
    const { items, total } = await listAccounts(serviceId, page);
    await ctx.editMessageReplyMarkup(inlineAccountsPage(serviceId, items, page, total).reply_markup);
    await ctx.answerCbQuery(`Стр. ${page}`);
  });

  // выбор конкретного аккаунта → подтверждение
  bot.action(/acc_pick:(.+)/, async (ctx) => {
    const accountId = (ctx.match as RegExpMatchArray)[1];
    await ctx.reply("Подтвердите выдачу выбранного лога:", inlineConfirm(accountId));
    await ctx.answerCbQuery();
  });

  // отмена
  bot.action(/acc_cancel:(.+)/, async (ctx) => {
    await ctx.answerCbQuery("Отменено");
  });

  // подтверждение → выдача
  bot.action(/acc_confirm:(.+)/, async (ctx) => {
    const accountId = (ctx.match as RegExpMatchArray)[1];
    const tgId = BigInt(ctx.from!.id);
    const res = await tryIssueSpecific(tgId, accountId);
    if (!res.ok) return ctx.answerCbQuery(res.reason, { show_alert: true });

    const a = res.account;
    const svc = await prisma.service.findUnique({ where: { id: a.serviceId } });

    // человекочитаемый блок по новому формату + осталось время
    const text = formatIssueBlock(svc?.slug ?? "", a);

    await ctx.reply(`Готово! Данные ниже:\n\n${text}`, inlineAfterIssue(a.id));
    await ctx.answerCbQuery("Выдано");

    // низкий запас
    const left = await prisma.account.count({ where: { serviceId: a.serviceId, status: "AVAILABLE" as any } });
    if (left <= Number(process.env.LOW_STOCK_THRESHOLD ?? 5)) {
      const admins = (process.env.ADMIN_IDS ?? "").split(",").filter(Boolean);
      for (const admin of admins) {
        await ctx.telegram.sendMessage(Number(admin), `⚠️ Мало аккаунтов по сервису ID=${a.serviceId}. Осталось: ${left}`).catch(() => {});
      }
    }
  });

  // JSON (расшифруем перед выдачей)
  bot.action(/show_json:(.+)/, async (ctx) => {
    const accountId = (ctx.match as RegExpMatchArray)[1];
    const acc = await prisma.account.findUnique({ where: { id: accountId } });
    if (!acc) return ctx.answerCbQuery("Не найдено", { show_alert: true });
    const svc = await prisma.service.findUnique({ where: { id: acc.serviceId } });

    const payload = {
      id: acc.id,
      service: svc?.slug,
      plan: acc.plan ?? null,
      duration: acc.duration ?? null,
      username: decryptMaybe(acc.username) ?? null,
      password: decryptMaybe(acc.password) ?? null,
      token: decryptMaybe(acc.token) ?? null,
      issued_at: acc.issuedAt?.toISOString() ?? null,
      expires_at: acc.expiresAt?.toISOString() ?? null,
      manager: { tg_username: process.env.MANAGER_USERNAME, tg_user_id: undefined }
    };

    const escape = (s: string) => s.replace(/[_*[\]()~`>#+\-=|{}.!]/g, "\\$&");
    await ctx.replyWithMarkdownV2("```json\n" + escape(JSON.stringify(payload, null, 2)) + "\n```");
    await ctx.answerCbQuery();
  });

  bot.action(/issue_problem:(.+)/, async (ctx) => {
  const accountId = (ctx.match as RegExpMatchArray)[1];
  const acc = await prisma.account.findUnique({ where: { id: accountId } });
  if (!acc) return ctx.answerCbQuery("Не найдено", { show_alert: true });

  const svc = await prisma.service.findUnique({ where: { id: acc.serviceId } });
  const u = ctx.from!;
  const msg =
    `🆘 Проблема с аккаунтом\n` +
    `• user: ${u.id} @${u.username ?? "-"}\n` +
    `• service: ${svc?.slug} (${svc?.name})\n` +
    `• account_id: ${acc.id}\n` +
    `• issued_at: ${acc.issuedAt?.toISOString() ?? "-"}\n` +
    `Опишите проблему:`;

  await ctx.answerCbQuery();
  await ctx.reply("Опишите проблему одним сообщением. Я передам админам.");
  // включаем простое «ожидание» следующего текста как репорт
  (ctx as any).session ||= {};
  (ctx as any).session.waitProblemFor = acc.id;
});

// перехват следующего текстового сообщения как тикет
bot.on("text", async (ctx, next) => {
  const s: any = (ctx as any).session;
  if (!s || !s.waitProblemFor) return next();

  const accountId = s.waitProblemFor as string;
  delete s.waitProblemFor;

  const acc = await prisma.account.findUnique({ where: { id: accountId } });
  const svc = acc ? await prisma.service.findUnique({ where: { id: acc.serviceId } }) : null;

  const admins = (process.env.ADMIN_IDS ?? "").split(",").filter(Boolean);
  const body =
    `🆘 Новый тикет\n` +
    `user: ${ctx.from!.id} @${ctx.from!.username ?? "-"}\n` +
    (svc ? `service: ${svc.slug} (${svc.name})\n` : "") +
    (acc ? `account_id: ${acc.id}\n` : "") +
    `text: ${ctx.message.text}`;

  for (const a of admins) {
    await ctx.telegram.sendMessage(Number(a), body).catch(() => {});
  }
  await ctx.reply("Спасибо! Сообщение передано админам.");
});
}
