import { useEffect } from "react";
import { Link } from "react-router-dom";
import { AuthCard } from "../components/AuthCard";
import { BUTTON } from "../styles";

export function NotFound() {
  useEffect(() => {
    document.title = "Page not found — League Caddie";
  }, []);

  return (
    <AuthCard title="Page not found">
      <p className="text-sm text-gray-600">The link may be wrong, or the page may have moved.</p>
      <Link to="/" className={`${BUTTON} w-full`}>
        Go to home page
      </Link>
    </AuthCard>
  );
}
