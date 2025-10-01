import { PrismaClient, AccountStatus } from "@prisma/client";
import { cfg } from "../config";
import { log } from "../utils/logger";

const prisma = new PrismaClient();

export function startReservationSweeper() {
  const intervalMs = 60 * 1000; // 1 мин
  const expireMin = cfg.reservationExpireMin;

  async function sweep() {
    const now = new Date();
    const cutoff = new Date(Date.now() - expireMin * 60 * 1000);

    // 1) сбрасываем старые RESERVED → AVAILABLE
    const r1 = await prisma.account.updateMany({
      where: { status: AccountStatus.RESERVED, reservedAt: { lt: cutoff }, issuedAt: null },
      data: { status: AccountStatus.AVAILABLE, reservedBy: null, reservedAt: null }
    });
    if (r1.count) log(`[sweeper] reset reserved→available: ${r1.count}`);

    // 2) истёкшие подписки: ISSUED с expiresAt < now → EXPIRED
    const r2 = await prisma.account.updateMany({
      where: {
        status: AccountStatus.ISSUED,
        expiresAt: { lt: now }
      },
      data: { status: AccountStatus.EXPIRED }
    });
    if (r2.count) log(`[sweeper] mark expired: ${r2.count}`);
  }

  sweep().catch((e) => log("[sweeper] error first run", e));
  return setInterval(() => sweep().catch((e) => log("[sweeper] error", e)), intervalMs);
}
