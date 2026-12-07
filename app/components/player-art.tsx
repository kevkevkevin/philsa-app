import { avatarPortrait } from "@/lib/players";

export function PlayerPortrait({ avatar, photoUrl, name, size = 48, className = "" }: {
  avatar?: string | null;
  photoUrl?: string | null;
  name?: string;
  size?: number;
  className?: string;
}) {
  const [, , art] = avatarPortrait(avatar, name);
  const fallback = `/images/avatars/${art}.svg`;
  return <img className={`player-portrait ${className}`} src={photoUrl || fallback}
    width={size} height={size} alt="" onError={photoUrl ? ({ currentTarget: image }) => {
      if (image.getAttribute("src") !== fallback) image.src = fallback;
    } : undefined} />;
}

export function Pickleball({ size = 40, className = "" }: { size?: number; className?: string }) {
  return <svg className={className} viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" focusable="false">
    <circle cx="32" cy="32" r="28" fill="#FFD015" />
    <path d="M16 12 A24 24 0 0 1 52 24" stroke="#FFF4B8" strokeWidth="3" strokeLinecap="round" fill="none" />
    <g fill="#0A318F">
      <circle cx="23" cy="21" r="3.5" /><circle cx="39" cy="18" r="3.2" />
      <circle cx="46" cy="32" r="3.6" /><circle cx="31" cy="33" r="3.8" /><circle cx="18" cy="36" r="3.3" />
      <circle cx="27" cy="47" r="3.4" /><circle cx="41" cy="45" r="3.1" />
    </g>
  </svg>;
}
