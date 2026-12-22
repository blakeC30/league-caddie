import { Link } from "react-router-dom";
import { TEXT_LINK } from "../styles";

export function BackLink({ to, children = "Dashboard" }: { to: string; children?: string }) {
  return (
    <Link to={to} aria-label={`Back to ${children}`} className={`${TEXT_LINK} gap-1`}>
      <svg className="w-4 h-4 -ml-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
      </svg>
      {children}
    </Link>
  );
}
