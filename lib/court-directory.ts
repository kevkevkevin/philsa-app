import type { Database } from "@/db/runtime-types";
import type { Venue } from "./play";

export const courtIdPattern = /^[a-z0-9-]{1,70}$/;

export async function listCourts(db: Database, includeArchived = false) {
  const { results } = await db.prepare(`SELECT id, details, archived_at FROM philsa_court_directory
    WHERE ? = 1 OR archived_at IS NULL ORDER BY archived_at IS NOT NULL, json_extract(details, '$.name') COLLATE NOCASE, id`)
    .bind(Number(includeArchived)).all<{ id: string; details: string; archived_at: string | null }>();
  return results.map(({ id, details, archived_at }) => ({ ...(JSON.parse(details) as Venue), id, archived: !!archived_at }));
}

export function readCourt(input: unknown): Omit<Venue, "id"> {
  const values = input && typeof input === "object" ? input as Record<string, unknown> : {};
  function text(key: string, max: number) {
    const value = values[key];
    const result = typeof value === "string" ? value.trim() : "";
    if (result.length > max) throw new Error("One of the court fields is too long.");
    return result;
  }
  function link(key: string) {
    const value = text(key, 1000);
    if (!value) return "";
    const url = URL.canParse(value) && new URL(value);
    if (!url || url.protocol !== "https:" || url.username || url.password) throw new Error("Use HTTPS links for the map, website, and WhatsApp.");
    return url.href;
  }
  const name = text("name", 100), city = text("city", 60), address = text("address", 200), type = text("type", 60);
  if (![name, city, address, type].every(Boolean)) throw new Error("Enter the court name, city, street address, and venue type.");
  const phone = text("phone", 32);
  const telephone = phone.replace(/[\s().-]/g, "");
  if (phone && !/^\+?\d{7,15}$/.test(telephone)) throw new Error("Enter a valid booking phone number, including the country code if available.");
  const coordinates = text("coordinates", 80);
  if (coordinates) {
    const numbers = coordinates.split(",").map((part) => part.trim());
    if (numbers.length !== 2 || !numbers.every((number) => /^-?\d+(?:\.\d+)?$/.test(number)) ||
        Math.abs(Number(numbers[0])) > 90 || Math.abs(Number(numbers[1])) > 180) throw new Error("Enter latitude and longitude as two comma-separated numbers.");
  }
  return { name, city, address, type, phone, telephone, coordinates: coordinates || undefined,
    neighborhood: text("neighborhood", 80), description: text("description", 600),
    link: link("link"), sourceLabel: text("sourceLabel", 40) || "Venue website", mapUrl: link("mapUrl") || undefined, whatsapp: link("whatsapp") || undefined };
}
