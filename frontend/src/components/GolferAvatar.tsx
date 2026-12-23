/**
 * GolferAvatar — an ESPN headshot, served at a predictable URL keyed by pga_tour_id.
 * Shows the golfer's initials when there is no id or the photo fails to load.
 */

import { useState } from "react";

interface Props {
  pgaTourId: string | null | undefined;
  name: string;
  /** Size and layout classes. */
  className?: string;
  /** Drops the color, for a golfer who can't be picked. */
  muted?: boolean;
}

export function GolferAvatar({ pgaTourId, name, className = "w-10 h-10", muted = false }: Props) {
  // The id that failed, not a flag, so a new golfer in the same spot gets a fresh try.
  const [failedId, setFailedId] = useState<string | null>(null);
  const circle = `rounded-full shrink-0 bg-stone-100 ${muted ? "grayscale" : ""} ${className}`;

  if (!pgaTourId || failedId === pgaTourId) {
    const words = name.split(" ");
    return (
      <svg viewBox="0 0 40 40" role="img" aria-label={name} className={circle}>
        <text x="20" y="25" textAnchor="middle" className="fill-gray-700 text-[14px] font-semibold">
          {words[0].charAt(0)}
          {words.length > 1 && words[words.length - 1].charAt(0)}
        </text>
      </svg>
    );
  }

  return (
    <img
      src={`https://a.espncdn.com/i/headshots/golf/players/full/${pgaTourId}.png`}
      alt={name}
      className={`object-cover object-top ${circle}`}
      onError={() => setFailedId(pgaTourId)}
    />
  );
}
