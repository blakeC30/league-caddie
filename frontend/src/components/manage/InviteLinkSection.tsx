import { useEffect, useRef, useState } from "react";
import type { League } from "../../api/endpoints";
import { BUTTON, CARD, GROUP, SECTION_TITLE } from "../../styles";

export interface InviteLinkSectionProps {
  league: League;
}

export function InviteLinkSection({ league }: InviteLinkSectionProps) {
  const [linkCopied, setLinkCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timerRef.current), []);

  function copyInviteLink() {
    const url = `${window.location.origin}/join/${league.invite_code}`;
    navigator.clipboard.writeText(url).then(() => {
      setLinkCopied(true);
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setLinkCopied(false), 2000);
    });
  }

  return (
    <section className={`${CARD} space-y-4`}>
      <div className="space-y-1">
        <h2 className={SECTION_TITLE}>Invite link</h2>
        <p className="text-sm text-gray-600">
          {!league.accepting_requests
            ? "New join requests are paused, so nobody can use this link until you reopen them."
            : league.auto_accept_requests
            ? "Send this link to your friends. Anyone who opens it can join right away."
            : "Send this link to your friends. You approve each person before they join."}
        </p>
      </div>
      <div className={GROUP}>
        <div className="flex items-center gap-3 py-2 pl-4 pr-2">
          <p className="flex-1 min-w-0 truncate text-gray-900">
            {window.location.origin}/join/{league.invite_code}
          </p>
          <button type="button" onClick={copyInviteLink} className={`${BUTTON} shrink-0`}>
            <span aria-live="polite">{linkCopied ? "Copied" : "Copy link"}</span>
          </button>
        </div>
        <p className="flex flex-wrap gap-x-3 px-4 py-3.5 text-gray-600">
          Join code <span className="font-mono font-bold text-gray-900 break-all">{league.invite_code}</span>
        </p>
      </div>
    </section>
  );
}
