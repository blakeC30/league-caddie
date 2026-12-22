import { choiceClass } from "./constants";

/** The 1×, 1.5× and 2× points buttons for one tournament. */
export function MultiplierPicker({ tournamentName, value, onChange }: {
  tournamentName: string;
  value: number;
  onChange: (multiplier: number) => void;
}) {
  return (
    <div role="group" aria-label={`Points multiplier for ${tournamentName}`} className="flex gap-1">
      {[1, 1.5, 2].map((m) => (
        <button key={m} type="button" aria-pressed={value === m} onClick={() => onChange(m)} className={choiceClass(value === m)}>
          {m}×
        </button>
      ))}
    </div>
  );
}
