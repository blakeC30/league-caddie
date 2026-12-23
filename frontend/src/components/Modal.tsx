/**
 * Modal — a window over the page.
 *
 * Built on <dialog>, so the browser keeps focus inside, closes on Escape and
 * hands focus back to the control that opened it.
 */

import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { FOCUS, SECTION_TITLE } from "../styles";

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // A layout effect, because the dialog must close before it leaves the page for focus to go back.
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="m-auto w-[calc(100%-2rem)] max-w-md max-h-[85dvh] overflow-y-auto bg-white text-gray-900 rounded-xl shadow-lg backdrop:bg-black/40"
    >
      <div className="p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <h2 id={titleId} className={`${SECTION_TITLE} min-w-0 break-words`}>{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className={`-my-2.5 -mr-2 w-11 h-11 shrink-0 flex items-center justify-center rounded-lg text-gray-600 hover:text-gray-900 transition-colors ${FOCUS}`}
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
