import { PrismaClient, AccountStatus, Prisma } from "@prisma/client";
import { redis, limitKey } from "../utils/redis";
import { cfg } from "../config";
import { parseDurationToExpiry, formatRemaining } from "../utils/datetime";
import { decryptMaybe, encryptMaybe } from "../utils/crypto";

const prisma = new PrismaClient();

export async function listServices(page: number, q?: string) {
  const take = cfg.pageSize;
  const skip = (page - 1) * take;
  const where: Prisma.ServiceWhereInput | undefined = q
    ? { OR: [
        { name: { contains: q, mode: Prisma.QueryMode.insensitive } },
        { slug: { contains: q, mode: Prisma.QueryMode.insensitive } },
      ]}
    : undefined;

  const [items, total] = await Promise.all([
    prisma.service.findMany({ where, skip, take, orderBy: { id: "asc" } }),
    prisma.service.count({ where }),
  ]);
  return { items, total };
}

export async function serviceById(id: number) {
  return prisma.service.findUnique({ where: { id } });
}
export async function serviceBySlug(slug: string) {
  return prisma.service.findUnique({ where: { slug } });
}

export async function listAccounts(serviceId: number, page: number) {
  const take = cfg.pageSize;
  const skip = (page - 1) * take;
  const [items, total] = await Promise.all([
    prisma.account.findMany({
      where: { serviceId, status: AccountStatus.AVAILABLE },
      skip, take, orderBy: { createdAt: "asc" },
      select: { id: true, username: true, plan: true, duration: true }
    }),
    prisma.account.count({ where: { serviceId, status: AccountStatus.AVAILABLE } })
  ]);
  return { items, total };
}

/** Разовая выдача конкретного аккаунта */
export async function tryIssueSpecific(tgId: bigint, accountId: string) {
  const account = await prisma.$transaction(async (tx) => {
    const a = await tx.account.findUnique({ where: { id: accountId } });
    if (!a || a.status !== AccountStatus.AVAILABLE) return null;

    const r = await tx.account.update({
      where: { id: a.id },
      data: { status: AccountStatus.RESERVED, reservedBy: tgId, reservedAt: new Date() },
    });

    const issuedAt = new Date();
    const expiresAt = a.expiresAt ?? parseDurationToExpiry(issuedAt, a.duration) ?? null;

    return tx.account.update({
      where: { id: r.id },
      data: { status: AccountStatus.ISSUED, issuedTo: tgId, issuedAt, expiresAt },
    });
  }, { isolationLevel: "Serializable" });

  if (!account) return { ok: false as const, reason: "Аккаунт уже недоступен." };

  const svc = await prisma.service.findUniqueOrThrow({ where: { id: account.serviceId } });
  const key = limitKey(Number(tgId), svc.slug);
  await redis.setex(key, 60 * 60 * 24 * cfg.issueLimitDays, "1");

  // зашифруем если нужно (обратная совместимость)
  await prisma.account.update({
    where: { id: account.id },
    data: {
      username: encryptMaybe(account.username),
      password: encryptMaybe(account.password),
      token: encryptMaybe(account.token),
    },
  });

  await prisma.historyIssue.create({
    data: {
      telegramId: tgId,
      accountId: account.id,
      serviceId: account.serviceId,
      managerContact: process.env.MANAGER_USERNAME ?? "@manager_username",
      format: "human",
    },
  });

  // читаемые поля
  const readable = {
    ...account,
    username: decryptMaybe(account.username) ?? undefined,
    password: decryptMaybe(account.password) ?? undefined,
    token: decryptMaybe(account.token) ?? undefined,
  };

  return { ok: true as const, account: readable };
}

/** Старый путь выдачи (без выбора конкретной записи) */
export async function tryIssue(tgId: bigint, serviceId: number, opts?: { bypassLimit?: boolean }) {
  const svc = await prisma.service.findUniqueOrThrow({ where: { id: serviceId } });
  const key = limitKey(Number(tgId), svc.slug);
  if (!opts?.bypassLimit) {
    const ttl = await redis.ttl(key);
    if (ttl > 0) return { ok: false as const, reason: `Вы уже получали ${svc.name}. Доступ через ${Math.ceil(ttl/86400)} д.` };
  }

  const account = await prisma.$transaction(async (tx) => {
    const a = await tx.account.findFirst({
      where: { serviceId, status: AccountStatus.AVAILABLE },
      orderBy: { createdAt: "asc" }
    });
    if (!a) return null;

    const r = await tx.account.update({
      where: { id: a.id },
      data: { status: AccountStatus.RESERVED, reservedBy: tgId, reservedAt: new Date() }
    });

    const issuedAt = new Date();
    const expiresAt = a.expiresAt ?? parseDurationToExpiry(issuedAt, a.duration) ?? null;

    return tx.account.update({
      where: { id: r.id },
      data: { status: AccountStatus.ISSUED, issuedTo: tgId, issuedAt, expiresAt }
    });
  }, { isolationLevel: "Serializable" });

  if (!account) return { ok: false as const, reason: "Для этого сервиса сейчас нет аккаунтов." };

  await redis.setex(key, 60*60*24*cfg.issueLimitDays, "1");
  await prisma.historyIssue.create({
    data: {
      telegramId: tgId, accountId: account.id, serviceId: account.serviceId,
      managerContact: process.env.MANAGER_USERNAME ?? "@manager_username", format: "human"
    }
  });

  const readable = {
    ...account,
    username: decryptMaybe(account.username) ?? undefined,
    password: decryptMaybe(account.password) ?? undefined,
    token: decryptMaybe(account.token) ?? undefined,
  };

  return { ok: true as const, account: readable };
}

// Вспом: название для Steam (рандом)
export function steamRandomTitle() {
  const list = cfg.steamGames;
  if (!list.length) return "Steam";
  return list[Math.floor(Math.random() * list.length)];
}

// Формат человеко-читаемого блока + хвост "осталось"
export function formatIssueBlock(serviceSlug: string, a: { id:string; plan?:string|null; duration?:string|null; username?:string|null; password?:string|null; token?:string|null; issuedAt?:Date|null; expiresAt?:Date|null; }) {
  let title = serviceSlug === "steam" ? steamRandomTitle() : (serviceSlug.charAt(0).toUpperCase()+serviceSlug.slice(1));
  const remain = formatRemaining(a.expiresAt);
  const header = `${title} ${a.plan ?? ""} ${a.duration ?? ""}`.trim();
  const lines = [
    header,
    "",
    a.username ? `${a.username}` : "",
    a.password ? `${a.password}` : "",
    a.token ? `${a.token}` : "",
    "",
    `ISSUED: ${a.issuedAt ? a.issuedAt.toISOString() : new Date().toISOString()} (UTC)`,
    a.expiresAt ? `Осталось: ${remain}` : undefined,
    `Contact manager: ${process.env.MANAGER_USERNAME}`
  ].filter(Boolean);
  return lines.join("\n");
}
