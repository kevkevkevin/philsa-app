import type { Venue } from "./play";

export type PlayerStatus = "pending" | "approved" | "banned";
export type ClubStatus = "pending" | "approved" | "rejected";

export type AdminPlayer = {
  id: string;
  email: string | null;
  displayName: string | null;
  username: string | null;
  status: PlayerStatus;
  self: boolean;
};

export type AdminClub = { id: string; name: string; city: string; owner: string | null; status: ClubStatus; description: string; website: string | null };
export type AdminCourt = Venue & { archived: boolean };

export function playerStatusMessage(status: PlayerStatus | null) {
  if (status === "pending") return "Your account is awaiting approval. You can browse and set up your profile while you wait.";
  if (status === "banned") return "Your account is banned from participating. Contact a PHILSA administrator for help.";
  return "";
}
