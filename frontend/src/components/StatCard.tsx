/**
 * StatCard — one number and its label. Has no box of its own: put several in a grid inside one card or board.
 */

export interface StatCardProps {
  label: string;
  value: string;
  sub?: string;
  onGreen?: boolean;
}

export function StatCard({ label, value, sub, onGreen = false }: StatCardProps) {
  const quiet = `text-sm ${onGreen ? "text-green-100" : "text-gray-600"}`;
  return (
    <div className="min-w-0">
      <p className={`whitespace-nowrap font-bold tabular-nums ${onGreen ? "text-xl sm:text-3xl text-white" : "text-xl text-gray-900"}`}>{value}</p>
      <p className={`mt-0.5 ${quiet}`}>{label}</p>
      {sub && <p className={`truncate ${quiet}`}>{sub}</p>}
    </div>
  );
}
