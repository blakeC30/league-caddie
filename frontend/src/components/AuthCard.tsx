import type { InputHTMLAttributes, ReactNode } from "react";
import { Link } from "react-router-dom";
import { FOCUS_ON_GREEN, INPUT, STATUS } from "../styles";
import { FlagIcon } from "./FlagIcon";

/**
 * Frame for the pages outside Layout. The card starts at the same height on every page.
 * `tone="redo"` is for dead ends: a broken link, a canceled checkout, a missing page. `intro` is one sentence under the title.
 */
export function AuthCard({ title, intro, tone = "go", children }: { title: ReactNode; intro?: ReactNode; tone?: "go" | "redo"; children: ReactNode }) {
  return (
    <main className="min-h-screen bg-green-900 px-4 sm:px-6 pt-6 sm:pt-20 pb-10">
      <div className="mx-auto max-w-md">
        <Link to="/" className={`inline-flex items-center gap-2 min-h-11 mb-3 text-lg font-semibold tracking-tight text-white rounded-lg ${FOCUS_ON_GREEN}`}>
          <FlagIcon className="w-5 h-5 flex-shrink-0" />
          League Caddie
        </Link>
        <div className="overflow-hidden rounded-xl bg-white">
          <div className={`px-5 sm:px-6 py-6 ${STATUS[tone === "go" ? "golfer" : "rest"].panel}`}>
            <h1 className="text-2xl font-bold leading-tight text-balance break-words">{title}</h1>
            {intro && <p className="mt-2 text-sm">{intro}</p>}
          </div>
          <div className="space-y-5 p-5 sm:p-6">{children}</div>
        </div>
      </div>
    </main>
  );
}

export function AuthField({ id, label, hint, ...input }: { id: string; label: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label htmlFor={id} className="block mb-1.5 text-sm font-medium text-gray-800">
        {label}
      </label>
      <input id={id} aria-describedby={hint && `${id}-hint`} className={INPUT} {...input} />
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-gray-600">
          {hint}
        </p>
      )}
    </div>
  );
}

export function AuthError({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-sm text-red-700 bg-white border border-red-300 rounded-lg px-4 py-3">
      {children}
    </p>
  );
}
