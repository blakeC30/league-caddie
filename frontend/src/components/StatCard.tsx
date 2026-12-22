/**
 * StatCard — one label and number. Has no box of its own: put several in a grid inside one card.
 */

export interface StatCardProps {
  label: string;
  value: string;
  sub?: string;
  color?: string;
  onGreen?: boolean;
}

export function StatCard({ label, value, sub, color, onGreen = false }: StatCardProps) {
  const quiet = onGreen ? "text-green-100" : "text-gray-600";
  return (
    <div className="min-w-0">
      <p className={`text-sm ${quiet}`}>{label}</p>
      <p className={`text-xl font-semibold tabular-nums ${color ?? (onGreen ? "text-white" : "text-gray-900")}`}>{value}</p>
      {sub && <p className={`text-sm truncate ${quiet}`}>{sub}</p>}
    </div>
  );
}
