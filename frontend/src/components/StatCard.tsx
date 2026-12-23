/**
 * StatCard — one number and its label. Has no box of its own: put several in a grid inside one card.
 */

export interface StatCardProps {
  label: string;
  value: string;
  sub?: string;
}

export function StatCard({ label, value, sub }: StatCardProps) {
  return (
    <div className="min-w-0">
      <p className="whitespace-nowrap font-display font-bold tabular-nums text-xl text-gray-900">{value}</p>
      <p className="mt-0.5 text-sm text-gray-600">{label}</p>
      {sub && <p className="truncate text-sm text-gray-600">{sub}</p>}
    </div>
  );
}
