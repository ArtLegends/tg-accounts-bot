import { Markup } from "telegraf";
import type { Service, Account } from "@prisma/client";
import { cfg } from "../config";

export const inlineTerms = () => {
  const rowUrl = cfg.termsUrl ? [[Markup.button.url("📄 Открыть пользовательское соглашение", cfg.termsUrl)]] : [];
  return Markup.inlineKeyboard([
    ...rowUrl,
    [Markup.button.callback("✅ Ознакомлен(-а)", "terms_confirm")]
  ]);
};

export const replyMenu = () =>
  Markup.keyboard([["📂 Получить данные"], ["👤 Профиль", "🎟 Промокод"], ["📜 История", "📖 Инструкция / Помощь"]]).resize();

export const inlineServicesPage = (items: Service[], page: number, total: number) => {
  const rows: ReturnType<typeof Markup.button.callback>[][] = [];
  for (const s of items) rows.push([Markup.button.callback(s.name, `svc_pick:${s.id}`)]);
  const pages = Math.max(1, Math.ceil(total / cfg.pageSize));
  const prev = Math.max(1, page - 1);
  const next = Math.min(pages, page + 1);
  rows.push([
    Markup.button.callback("«", `svc_page:1`),
    Markup.button.callback(`‹`, `svc_page:${prev}`),
    Markup.button.callback(`${page}/${pages}`, `noop`),
    Markup.button.callback(`›`, `svc_page:${next}`),
    Markup.button.callback("»", `svc_page:${pages}`)
  ]);
  return Markup.inlineKeyboard(rows);
};

export const inlineAccountsPage = (
  serviceId: number,
  accounts: Pick<Account, "id" | "username" | "plan" | "duration">[],
  page: number,
  total: number
) => {
  const rows: ReturnType<typeof Markup.button.callback>[][] = [];

  // одна строка = "выбрать аккаунт"
  for (const a of accounts) {
    const login = a.username ?? "(без логина)";
    const plan = a.plan ?? "-";
    const dur = a.duration ?? "-";
    rows.push([Markup.button.callback(`Выбрать: ${login} | ${plan} | ${dur}`, `acc_pick:${a.id}`)]);
  }

  const pages = Math.max(1, Math.ceil(total / cfg.pageSize));
  const prev = Math.max(1, page - 1);
  const next = Math.min(pages, page + 1);
  rows.push([
    Markup.button.callback("«", `acc_page:${serviceId}:1`),
    Markup.button.callback("‹", `acc_page:${serviceId}:${prev}`),
    Markup.button.callback(`${page}/${pages}`, `noop`),
    Markup.button.callback("›", `acc_page:${serviceId}:${next}`),
    Markup.button.callback("»", `acc_page:${serviceId}:${pages}`)
  ]);

  return Markup.inlineKeyboard(rows);
};

export const inlineConfirm = (id: string) =>
  Markup.inlineKeyboard([
    [Markup.button.callback("✅ Подтвердить получение", `acc_confirm:${id}`),
    Markup.button.callback("❌ Отмена", `acc_cancel:${id}`)]
  ]);

export const inlineAfterIssue = (accountId: string) =>
  Markup.inlineKeyboard([
    [Markup.button.callback("🧾 Показать JSON", `show_json:${accountId}`)],
    [Markup.button.callback("🆘 Проблема", `issue_problem:${accountId}`)]   // ← добавили
  ]);