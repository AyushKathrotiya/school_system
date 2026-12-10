import { redis } from "@/lib/redis";

const MAX_FAILS_PER_ACCOUNT = 5;
const MAX_FAILS_PER_IP = 30;
const WINDOW_SECONDS = 15 * 60;

const acctKey = (id: string) => `login:fail:acct:${id}`;
const ipKey = (ip: string) => `login:fail:ip:${ip}`;

/** Returns seconds remaining if this login id or IP is temporarily locked, otherwise 0. */
export async function lockedFor(identifier: string, ip: string): Promise<number> {
  const [a, i] = await redis.mget(acctKey(identifier), ipKey(ip));
  if (Number(a) >= MAX_FAILS_PER_ACCOUNT) return Math.max(await redis.ttl(acctKey(identifier)), 1);
  if (Number(i) >= MAX_FAILS_PER_IP) return Math.max(await redis.ttl(ipKey(ip)), 1);
  return 0;
}

export async function recordFailure(identifier: string, ip: string) {
  await redis
    .multi()
    .incr(acctKey(identifier))
    .expire(acctKey(identifier), WINDOW_SECONDS, "NX")
    .incr(ipKey(ip))
    .expire(ipKey(ip), WINDOW_SECONDS, "NX")
    .exec();
}

export async function clearFailures(identifier: string) {
  await redis.del(acctKey(identifier));
}
