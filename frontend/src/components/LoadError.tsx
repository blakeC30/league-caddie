import { BUTTON, CARD } from "../styles";

/** Shown in place of data that failed to load. `what` completes "We couldn't load …". */
export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div role="alert" className={CARD}>
      <p className="font-semibold text-gray-900">We couldn't load {what}</p>
      <p className="mt-1 mb-4 text-sm text-gray-600">Check your connection and try again.</p>
      <button type="button" onClick={onRetry} className={BUTTON}>
        Try again
      </button>
    </div>
  );
}
