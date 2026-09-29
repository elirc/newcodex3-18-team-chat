import Redis from "ioredis";

const redis = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379");
const ttlSeconds = 45;

export async function heartbeat(userId: string, socketId: string) {
  await redis.set(`presence:${userId}:${socketId}`, "online", "EX", ttlSeconds);
}

export async function removeSocket(userId: string, socketId: string) {
  await redis.del(`presence:${userId}:${socketId}`);
}

export async function isOnline(userId: string) {
  const keys = await redis.keys(`presence:${userId}:*`);
  return keys.length > 0;
}

export async function setTyping(conversationId: string, userId: string) {
  await redis.set(`typing:${conversationId}:${userId}`, "typing", "EX", 5);
}
