import Redis from "ioredis";
import { cfg } from "../config";
export const redis = new Redis(cfg.redisUrl);
export const limitKey = (tgId: number | bigint, serviceSlug: string) => `limit:${tgId}:${serviceSlug}`;
