import type { ReactNode } from "react";

/**
 * The small line icons used around the app. They are drawn here as SVG
 * shapes rather than loaded from an icon library, so the app carries no
 * outside artwork and works offline.
 */

export type IconName =
  | "home"
  | "trophy"
  | "settings"
  | "heart"
  | "heartFilled"
  | "back"
  | "chevrons"
  | "plus"
  | "check"
  | "soundOn"
  | "soundOff"
  | "keyboard"
  | "pencil"
  | "trash"
  | "play"
  | "pause"
  | "restart"
  | "flag"
  | "clock"
  | "close";

const SHAPES: Record<IconName, ReactNode> = {
  home: (
    <>
      <path d="M4 11.500 12 4l8 7.500" />
      <path d="M6.500 10v9.500h11V10" />
    </>
  ),
  trophy: (
    <>
      <path d="M8 4.500h8v5a4 4 0 0 1-8 0z" />
      <path d="M8 6H5v1.500A3 3 0 0 0 8 10.500M16 6h3v1.500a3 3 0 0 1-3 3" />
      <path d="M12 13.500V17M8.500 19.500h7M9.500 17h5" />
    </>
  ),
  settings: (
    <>
      <path d="M5 7h9M18 7h1M5 12h2M11 12h8M5 17h7M16 17h3" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="14" cy="17" r="2" />
    </>
  ),
  heart: <path d="M12 19.500s-7-4.300-7-9.300A3.900 3.900 0 0 1 12 8a3.900 3.900 0 0 1 7 2.200c0 5-7 9.300-7 9.300z" />,
  heartFilled: (
    <path
      d="M12 19.500s-7-4.300-7-9.300A3.900 3.900 0 0 1 12 8a3.900 3.900 0 0 1 7 2.200c0 5-7 9.300-7 9.300z"
      fill="currentColor"
    />
  ),
  back: <path d="M14.500 5.500 8 12l6.500 6.500" />,
  chevrons: <path d="m8 9.500 4-4 4 4M8 14.500l4 4 4-4" />,
  plus: <path d="M12 5.500v13M5.500 12h13" />,
  check: <path d="m5.500 12.500 4.500 4.500 8.500-10" />,
  soundOn: (
    <>
      <path d="M4.500 10v4h3l4.500 3.500v-11L7.500 10z" />
      <path d="M15.500 9.500a3.500 3.500 0 0 1 0 5M17.800 7a7 7 0 0 1 0 10" />
    </>
  ),
  soundOff: (
    <>
      <path d="M4.500 10v4h3l4.500 3.500v-11L7.500 10z" />
      <path d="m16 9.500 4.500 5M20.500 9.500 16 14.500" />
    </>
  ),
  keyboard: (
    <>
      <rect x="3.500" y="6.500" width="17" height="11" rx="2.500" />
      <path d="M7 10h.01M10.300 10h.01M13.700 10h.01M17 10h.01M8 14h8" />
    </>
  ),
  pencil: <path d="m5 19 .800-3.800L15.500 5.500l3 3-9.700 9.700zM13.500 7.500l3 3" />,
  trash: (
    <>
      <path d="M5.500 7.500h13M9.500 7.500V5.500h5v2M7 7.500l.800 11h8.400l.800-11" />
      <path d="M10.500 11v4.500M13.500 11v4.500" />
    </>
  ),
  play: <path d="M8 5.500v13l10.500-6.500z" fill="currentColor" />,
  pause: <path d="M8.500 5.500v13M15.500 5.500v13" />,
  restart: (
    <>
      <path d="M18.500 12a6.500 6.500 0 1 1-2.200-4.900" />
      <path d="M18.800 4.500v3.700h-3.700" />
    </>
  ),
  flag: (
    <>
      <path d="M7 20V4.500" />
      <path d="M7 5.500h10l-2.500 3.300L17 12H7z" fill="currentColor" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="7.500" />
      <path d="M12 8v4.300l2.700 1.700" />
    </>
  ),
  close: <path d="m6.500 6.500 11 11M17.500 6.500l-11 11" />,
};

interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
}

export function Icon({ name, size = 20, className }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.800"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {SHAPES[name]}
    </svg>
  );
}
