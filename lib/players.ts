import type { ClubStatus } from "./moderation";

export const skillLevels = [
  { value: 1, name: "Novice", detail: "New paddle, first rallies." },
  { value: 2, name: "Beginner", detail: "Getting the hang of the game." },
  { value: 3, name: "Intermediate", detail: "Keeping rallies going and adding strategy." },
  { value: 4, name: "Advanced", detail: "Placing shots and playing with purpose." },
  { value: 5, name: "Dink Wizard", detail: "Making magic in the kitchen." },
] as const;

export const avatars = [
  ["🐼", "Marco", "marco"], ["🦊", "Bea", "bea"], ["🐯", "Faisal", "faisal"], ["🦅", "Jomar", "jomar"],
  ["🐙", "Lina", "lina"], ["🐬", "Noura", "noura"], ["🦝", "Rami", "rami"], ["🐸", "Maya", "maya"],
  ["🤖", "Priya", "priya"], ["🌵", "Kai", "kai"], ["⚡", "Sofia", "sofia"], ["✨", "Sam", "sam"],
] as const;

export function avatarPortrait(avatar?: string | null, name = "") {
  const seed = Array.from(name.toLowerCase()).reduce((hash, letter) => (hash * 31 + letter.codePointAt(0)!) >>> 0, 0);
  return avatars.find(([id]) => avatar === id) ?? avatars[seed % avatars.length];
}

export const saudiCities = [
  "Abha", "Al Bahah", "Al Hofuf", "Al Jubail", "Al Khobar", "Al Kharj", "Al Qatif", "Al Ula", "Arar",
  "Buraydah", "Dammam", "Dhahran", "Hail", "Jeddah", "Jazan", "Khamis Mushait", "Madinah", "Makkah",
  "Najran", "Riyadh", "Sakaka", "Tabuk", "Taif", "Yanbu",
] as const;

export type PlayerSkill = (typeof skillLevels)[number]["value"];
export type PlayerAvatar = (typeof avatars)[number][0];
export type MatchCategory = "women" | "men";

export const matchCategoryLabels: Record<MatchCategory, string> = { women: "Women’s doubles", men: "Men’s doubles" };

export function matchCategory(value: unknown): MatchCategory | null {
  return value === "women" || value === "men" ? value : null;
}

export type Club = {
  id: string;
  name: string;
  city: string;
  description: string;
  website: string | null;
  bannerUrl?: string;
  owned?: boolean;
  status?: ClubStatus;
  joinPolicy: ClubJoinPolicy;
  managesMembership?: boolean;
  membershipRequests?: number;
};

export type ClubJoinPolicy = "open" | "approval";
export type ClubRequestStatus = "pending" | "declined";
export type ClubRegistration = Pick<Club, "name" | "city" | "description" | "website" | "joinPolicy">;
export type ClubMember = Pick<Player, "id" | "display_name" | "username" | "avatar" | "photoUrl">;
export type ClubJoinRequest = ClubMember & { requestedAt: string };
export type ClubRoster = { chairman: ClubMember | null; members: ClubMember[]; memberCount: number; nextOffset: number | null };

export type PlayerFields = {
  display_name: string;
  username: string;
  avatar: PlayerAvatar;
  city: string;
  skill_level: PlayerSkill;
  club_id: string | null;
  match_category?: MatchCategory | null;
};

export const nameLockDays = 30;
export type Player = PlayerFields & { id: string; photoUrl?: string | null; names_locked_until?: string | null;
  requested_club_id?: string | null; club_request_status?: ClubRequestStatus | null };

export type MatchResult = {
  id: string;
  session_id: string | null;
  venue: string;
  court: string;
  team_a: [string, string];
  team_b: [string, string];
  score_a: number;
  score_b: number;
  target: number;
  first_server: string;
  first_receiver: string;
  played_at: string;
};

const usernamePattern = /^[a-z0-9][a-z0-9_]{2,23}$/;

export function makeUsername(name: string) {
  const base = name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 16);
  return `${base || "player"}_${crypto.randomUUID().slice(0, 6)}`;
}

export function playerFields(values: PlayerFields): PlayerFields {
  const fields = {
    display_name: values.display_name.trim(), city: values.city.trim(),
    username: values.username.trim().toLowerCase(),
    avatar: values.avatar, skill_level: values.skill_level, club_id: values.club_id, match_category: matchCategory(values.match_category),
  };
  if (fields.display_name.length < 2 || fields.display_name.length > 40) throw new Error("Enter a display name with 2 to 40 characters.");
  if (!usernamePattern.test(fields.username)) throw new Error("Use 3–24 letters, numbers or underscores for your username. Start with a letter or number.");
  if (fields.city.length < 2 || fields.city.length > 60) throw new Error("Enter your city in Saudi Arabia.");
  if (!skillLevels.some((level) => level.value === fields.skill_level)) throw new Error("Choose your skill level.");
  if (!avatars.some(([emoji]) => emoji === fields.avatar)) throw new Error("Choose an avatar.");
  return fields;
}
