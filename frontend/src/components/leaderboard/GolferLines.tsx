import { GolferAvatar } from "../GolferAvatar";

/** Your golfers on a green board in a playoff week, when there is more than one. */
export function GolferLines({ golfers }: { golfers: { pgaTourId: string; name: string; note?: string | null }[] }) {
  return (
    <ul className="mt-3 space-y-3">
      {golfers.map((g) => (
        <li key={g.pgaTourId} className="flex items-center gap-3">
          <GolferAvatar pgaTourId={g.pgaTourId} name={g.name} className="size-12" />
          <div className="min-w-0">
            <p className="font-display text-lg font-bold leading-tight">{g.name}</p>
            {g.note && <p className="tabular-nums">{g.note}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}
