/**
 * PrivacyPolicy — self-hosted privacy policy page.
 *
 * The policy HTML is served from /privacy-policy.html and rendered
 * in an iframe as tall as its text. To update, replace the HTML file in frontend/public/.
 *
 * Route: /privacy
 */

import { useEffect } from "react";
import { Link } from "react-router-dom";
import { FlagIcon } from "../components/FlagIcon";
import { CARD, FOCUS_ON_GREEN } from "../styles";

export function PrivacyPolicy() {
  useEffect(() => {
    document.title = "Privacy Policy — League Caddie";
  }, []);

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="bg-green-900 text-white px-4">
        <div className="max-w-4xl mx-auto h-14 flex items-center justify-between">
          <Link to="/" className={`flex items-center gap-2 min-h-11 text-lg font-semibold tracking-tight rounded-lg ${FOCUS_ON_GREEN}`}>
            <FlagIcon className="w-5 h-5" />
            League Caddie
          </Link>
          <Link to="/" className={`inline-flex items-center min-h-11 text-sm font-medium text-green-100 hover:text-white transition-colors rounded-lg ${FOCUS_ON_GREEN}`}>
            Back to site
          </Link>
        </div>
      </nav>

      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className={CARD}>
          <iframe
            src="/privacy-policy.html"
            title="Privacy Policy"
            className="w-full border-0"
            style={{ minHeight: "80vh" }}
            onLoad={(e) => {
              const iframe = e.target as HTMLIFrameElement;
              try {
                const height = iframe.contentDocument?.body.scrollHeight;
                if (height) {
                  iframe.style.height = `${height + 40}px`;
                }
              } catch {
                // Cross-origin — keep minHeight fallback
              }
            }}
          />
        </div>
      </div>
    </div>
  );
}
