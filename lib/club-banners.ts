export const bannerUploadLimit = 4 * 1024 * 1024;
export const bannerMimeTypes = ["image/jpeg", "image/png", "image/webp"] as const;

export function clubBannerUrl(id: string, key: string) {
  return `/api/club-banner?club=${encodeURIComponent(id)}&v=${encodeURIComponent(key.split("/").at(-1) || "")}`;
}
