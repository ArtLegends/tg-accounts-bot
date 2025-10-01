import type { Context, MiddlewareFn } from "telegraf";
import { redis } from "../utils/redis";

export const rateLimitPerUser = (limitMs: number = 1000): MiddlewareFn<Context> => {
  return async (ctx, next) => {
    const userId = ctx.from?.id;
    if (!userId) return next();

    const key = `rate:${userId}`;
    const set = await redis.set(key, "1", "PX", limitMs, "NX"); // set if not exists, with TTL
    if (set !== "OK") {
      // уже есть — рановато
      if ("answerCbQuery" in ctx && (ctx as any).answerCbQuery) {
        await (ctx as any).answerCbQuery("Слишком часто, подождите секунду…", { show_alert: false }).catch(() => {});
      } else {
        await ctx.reply("Слишком часто, подождите секунду…").catch(() => {});
      }
      return;
    }

    return next();
  };
};
