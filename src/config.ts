import "dotenv/config";
export const cfg = {
  token: process.env.BOT_TOKEN!,
  adminIds: (process.env.ADMIN_IDS ?? "").split(",").filter(Boolean).map(Number),
  managerUsername: process.env.MANAGER_USERNAME ?? "@manager_username",
  pageSize: Number(process.env.PAGE_SIZE ?? 8),
  issueLimitDays: Number(process.env.ISSUE_LIMIT_DAYS ?? 7),
  reservationExpireMin: Number(process.env.RESERVATION_EXPIRE_MIN ?? 10),
  redisUrl: process.env.REDIS_URL!,
  termsUrl: process.env.TERMS_URL ?? "",
  helpUrl: process.env.HELP_URL ?? "",
  steamGames: (process.env.STEAM_GAMES ?? "").split(",").map(s => s.trim()).filter(Boolean),
  lowStockThreshold: Number(process.env.LOW_STOCK_THRESHOLD ?? 5),
};
