import type { InputHTMLAttributes, ReactNode } from "react";
import { Link } from "react-router-dom";
import { CARD, FOCUS_ON_GREEN, INPUT, PAGE_TITLE } from "../styles";
import { CourseArt } from "./CourseArt";
import { FlagIcon } from "./FlagIcon";

/** Frame for the pages outside Layout. `art` moves the card left on wide screens and shows the course beside it. */
export function AuthCard({ title, art = false, children }: { title: string; art?: boolean; children: ReactNode }) {
  return (
    <main className="relative min-h-screen overflow-hidden bg-green-900 px-4 sm:px-6 py-6 sm:py-10 flex flex-col justify-center">
      {art && (
        <div className="absolute inset-0 max-lg:hidden">
          {/* Mirrored, as in the closing section of Welcome */}
          <CourseArt className="absolute top-0 left-1/2 ml-10 w-[1088px] -scale-x-100" />
        </div>
      )}
      <div className={`relative w-full mx-auto ${art ? "max-w-md lg:max-w-6xl" : "max-w-md"}`}>
        <div className="max-w-md">
          <Link to="/" className={`inline-flex items-center gap-2 min-h-11 mb-3 text-lg font-semibold tracking-tight text-white rounded-lg ${FOCUS_ON_GREEN}`}>
            <FlagIcon className="w-5 h-5 flex-shrink-0" />
            League Caddie
          </Link>
          <div className={`${CARD} space-y-5`}>
            <h1 className={`${PAGE_TITLE} break-words`}>{title}</h1>
            {children}
          </div>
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
    <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-300 rounded-lg px-4 py-3">
      {children}
    </p>
  );
}
