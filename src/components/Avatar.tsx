import type { Profile } from "../services/appData";

interface AvatarProps {
  profile: Pick<Profile, "name" | "color">;
  size?: number;
}

/** The round badge with a player's initial. */
export function Avatar({ profile, size = 32 }: AvatarProps) {
  const initial = [...profile.name.trim()][0]?.toUpperCase() ?? "?";
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, fontSize: size * 0.46, background: profile.color }}
      aria-hidden="true"
    >
      {initial}
    </span>
  );
}
