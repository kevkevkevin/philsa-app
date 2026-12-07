import type { PlayerAvatar, PlayerSkill } from "./players";

export const levels = ["All levels", "Beginner friendly", "Intermediate", "Advanced"] as const;
export type Level = (typeof levels)[number];
export const maxSessionCourts = 20;

export type Session = {
  id: string;
  title: string;
  venue: string;
  court: string;
  courts?: string[];
  mapUrl: string;
  startsAt: string;
  endedAt?: string | null;
  priceHalalas?: number | null;
  duration: number;
  capacity: number;
  level: Level;
  notes: string;
  host: string;
  players: string[];
  roster?: { name: string; avatar?: PlayerAvatar; host: boolean; profileId?: string; username?: string; skill?: PlayerSkill }[];
  myJoinPoints?: number;
  joined: boolean;
  owned: boolean;
  hasRecap?: boolean;
  sample?: boolean;
};

export type SessionInput = Pick<Session, "title" | "venue" | "mapUrl" | "startsAt" | "duration" | "capacity" | "level" | "notes" | "host" | "priceHalalas"> & {
  courts: string[];
};

export type SessionAction = "join" | "leave" | "cancel" | "end";

export function parsePriceHalalas(value: string) {
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value)) throw new Error("Enter a price with up to two decimal places.");
  const [riyals, fraction = ""] = value.split(".");
  const halalas = Number(riyals) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(halalas)) throw new Error("Enter a valid price in SAR.");
  return halalas;
}

export function openPlayPrice(halalas: number) {
  if (halalas === 0) return "Free";
  const decimals = halalas % 100 === 0 ? 0 : 2;
  return `SAR ${(halalas / 100).toLocaleString("en-SA", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}

export function sessionCourts(session: Session): string[] {
  return session.courts?.length ? session.courts : [session.court];
}

export function sessionCourtLabel(session: Session) {
  const courts = sessionCourts(session);
  return courts.length === 1 ? courts[0] : `${courts.length} courts`;
}

export type Venue = {
  id: string;
  name: string;
  neighborhood: string;
  address: string;
  city?: string;
  type: string;
  description: string;
  phone: string;
  telephone: string;
  link: string;
  sourceLabel: string;
  whatsapp?: string;
  coordinates?: string;
  mapUrl?: string;
};

export const venues: Venue[] = [
  {
    id: "red-sea",
    name: "Red Sea Pickleball",
    neighborhood: "Al Muhammadiyah",
    address: "JEMB7681, Naim Bin Malik Al Jathami Street, Jeddah",
    type: "Outdoor",
    description: "An outdoor pickleball venue in north Jeddah. Call the venue about court times and rates.",
    phone: "+966 50 565 1588",
    telephone: "+966505651588",
    link: "https://maps.yango.com/en-sa/org/red_sea_pickleball/53259337491/",
    sourceLabel: "Venue listing",
  },
  {
    id: "pursuit",
    name: "Padel Pursuit",
    neighborhood: "Al Khalidiyyah",
    address: "Mohammed Melibari, Al Khalidiyyah, Jeddah 23421",
    type: "Multi-sport venue",
    description: "Padel Pursuit advertises both padel and pickleball. Ask the booking team for a pickleball court.",
    phone: "+966 58 108 0272",
    telephone: "+966581080272",
    whatsapp: "https://wa.me/966581080272",
    link: "https://padelpursuit.com/",
    sourceLabel: "Venue website",
    coordinates: "21.5485625,39.1329375",
  },
];

const zone = "Asia/Riyadh";
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
const dateParts = new Intl.DateTimeFormat("en", { timeZone: zone, month: "short", day: "numeric", weekday: "short" });
const timeFormat = new Intl.DateTimeFormat("en", { timeZone: zone, hour: "numeric", minute: "2-digit", hour12: true });
const fullDate = new Intl.DateTimeFormat("en", { timeZone: zone, weekday: "long", month: "long", day: "numeric" });

export function jeddahDate(date = new Date()) {
  return dayKey.format(date);
}

export function jeddahTime(startsAt: string) {
  return timeFormat.format(new Date(startsAt));
}

export function displayDate(startsAt: string) {
  return fullDate.format(new Date(startsAt));
}

export function sessionDateParts(startsAt: string) {
  return Object.fromEntries(dateParts.formatToParts(new Date(startsAt)).map(({ type, value }) => [type, value]));
}

export function venueQuery(venue: Venue) {
  return venue.coordinates || [venue.name, venue.address, venue.city ?? "Jeddah"].join(", ");
}

export function venueMapUrl(venue: Venue) {
  return venue.mapUrl || googleMaps(venueQuery(venue));
}

export function googleMaps(query: string) {
  return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(query);
}

export function mapTarget(link: string, fallback: string) {
  try {
    const url = new URL(link);
    if (url.hostname === "google.com" || url.hostname.endsWith(".google.com") || url.hostname === "maps.apple.com") {
      const query = url.searchParams.get("query") || url.searchParams.get("q") || url.searchParams.get("ll");
      const coordinates = url.href.match(/@(-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?)/)?.[1];
      const place = url.pathname.match(/\/maps\/(?:place|search)\/([^/]+)/)?.[1];
      if (query) return query;
      if (coordinates) return coordinates;
      if (place) return decodeURIComponent(place).replaceAll("+", " ");
    }
  } catch {
    return fallback;
  }
  return fallback;
}

export function sampleSessions(today: string): Session[] {
  return [
    {
      id: "sample-sunset",
      title: "Sunset Dinks",
      venue: venues[0].name,
      court: "Court 1",
      courts: ["Court 1", "Court 2"],
      mapUrl: googleMaps(venueQuery(venues[0])),
      startsAt: new Date(Date.parse(`${today}T18:30:00+03:00`) + 86400000).toISOString(),
      duration: 90,
      capacity: 8,
      level: "All levels",
      notes: "A relaxed doubles rotation. Bring your paddle and water.",
      host: "Mika",
      players: ["Mika", "Lina", "Sam", "Jules", "Noor"],
      joined: false,
      owned: false,
      sample: true,
    },
    {
      id: "sample-weekend",
      title: "Weekend Rally",
      venue: venues[1].name,
      court: "Court 2",
      mapUrl: googleMaps(venueQuery(venues[1])),
      startsAt: new Date(Date.parse(`${today}T19:00:00+03:00`) + 2 * 86400000).toISOString(),
      duration: 120,
      capacity: 10,
      level: "Beginner friendly",
      notes: "Pick up the basics with a friendly group and rotate in for casual games.",
      host: "Kai",
      players: ["Kai", "Aya", "Jo", "Dani", "Alex", "Mae"],
      joined: false,
      owned: false,
      sample: true,
    },
  ];
}
