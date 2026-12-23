/**
 * ClearableInput — a text input with an "X" clear button when non-empty.
 *
 * Drop-in replacement for <input type="text" /> — passes all props through.
 * Looks like every other input unless you pass your own className.
 * The clear button appears inside the input on the right side.
 */

import { forwardRef } from "react";
import { FOCUS_INSET, INPUT } from "../styles";

interface ClearableInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  onClear: () => void;
}

export const ClearableInput = forwardRef<HTMLInputElement, ClearableInputProps>(
  function ClearableInput({ onClear, value, className = INPUT, ...rest }, ref) {
    const hasValue = typeof value === "string" && value.length > 0;
    return (
      <div className="relative">
        <input
          ref={ref}
          type="text"
          value={value}
          className={`${className} ${hasValue ? "pr-11" : ""}`}
          {...rest}
        />
        {hasValue && (
          <button
            type="button"
            onClick={onClear}
            className={`absolute right-0 inset-y-0 w-11 flex items-center justify-center rounded-lg text-gray-600 hover:text-gray-900 transition-colors ${FOCUS_INSET}`}
            aria-label="Clear search"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>
    );
  }
);
