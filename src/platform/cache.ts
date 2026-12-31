import { createClient } from "redis";
import { reads } from "./metrics";
const TTL = 300;
const client = process.env.REDIS_URL
  ? createClient({
      url: process.env.REDIS_URL,
      disableOfflineQueue: true,
      socket: {
        connectTimeout: 1000,
        reconnectStrategy: (n) => Math.min(200 * n, 3000),
      },
    })
  : null;
let warned = false;
client?.on("error", () => {
  if (!warned) console.warn(JSON.stringify({ event: "cache-offline" }));
  warned = true;
});
client?.on("ready", () => {
  warned = false;
});
export function connectCache() {
  void client?.connect().catch(() => undefined);
}
export const closeCache = () => client?.destroy();
/** A slow cache must never hold a request longer than the database would. */
const within = <T>(p: Promise<T>) =>
  Promise.race([
    p,
    new Promise<null>((r) => setTimeout(() => r(null), 100).unref()),
  ]).catch(() => null);
/**
 * Entries describe one immutable campaign version, so they never need
 * invalidation: a new decision simply produces a new key.
 */
export async function remember<T>(key: string, load: () => Promise<T>) {
  if (!client?.isReady) {
    reads.inc({ result: "bypass" });
    return { value: await load(), source: "database" };
  }
  const found = await within(client.get(key));
  if (found) {
    reads.inc({ result: "hit" });
    return { value: JSON.parse(String(found)) as T, source: "cache" };
  }
  reads.inc({ result: "miss" });
  const value = await load();
  void within(client.set(key, JSON.stringify(value), { EX: TTL }));
  return { value, source: "database" };
}
