import { createClient } from "redis";

const redisUrl = process.env.REDIS_URL || "redis://localhost:6379";
export const redis = createClient({ url: redisUrl });

export async function initRedis() {
  redis.on("error", (err) => console.error("Redis Client Error", err));
  await redis.connect();
}
