export const clubBannerSize = { width: 1500, height: 500 };

export function clubBannerUrl(id: string, key: string) {
  return `/api/club-banner?club=${encodeURIComponent(id)}&v=${encodeURIComponent(key.split("/").at(-1) || "")}`;
}
