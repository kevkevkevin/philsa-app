import { env } from "cloudflare:workers";
import type { BannerStorage, Database } from "./runtime-types";

export function getDatabase(): Database | undefined {
  return env.DB;
}

export function getBannerStorage(): BannerStorage | undefined {
  const bucket = env.BUCKET;
  if (!bucket) return undefined;
  return {
    async get(key) {
      const object = await bucket.get(key);
      return object && {
        body: object.body,
        contentType: object.httpMetadata?.contentType || "application/octet-stream",
        etag: object.httpEtag,
      };
    },
    async put(key, bytes, contentType) {
      await bucket.put(key, bytes, { httpMetadata: { contentType } });
    },
    delete: (key) => bucket.delete(key),
  };
}
