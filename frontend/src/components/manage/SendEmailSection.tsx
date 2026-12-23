import { useState } from "react";
import type { LeagueMember } from "../../api/endpoints";
import { useSendLeagueEmail, useLeagueEmails } from "../../hooks/useLeague";
import { BUTTON, CARD, GROUP, INPUT, SECTION_TITLE, TEXT_LINK } from "../../styles";

export interface SendEmailSectionProps {
  leagueId: string;
  members: LeagueMember[] | undefined;
}

export function SendEmailSection({ leagueId, members }: SendEmailSectionProps) {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [success, setSuccess] = useState<{ count: number } | null>(null);
  const [error, setError] = useState("");
  const [showHistory, setShowHistory] = useState(false);

  const sendEmail = useSendLeagueEmail(leagueId);
  const { data: emailHistory } = useLeagueEmails(leagueId);

  const approved = members?.filter((m) => m.status === "approved") ?? [];
  const optedIn = approved.filter((m) => m.user.manager_emails_enabled);
  const optedOutCount = approved.length - optedIn.length;

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess(null);

    try {
      const result = await sendEmail.mutateAsync({
        recipient_user_ids: [], // empty = all opted-in
        subject: subject.trim(),
        body: body.trim(),
      });
      setSuccess({ count: result.recipient_count });
      setSubject("");
      setBody("");
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setError(msg ?? "The email wasn't sent. Try again.");
    }
  }

  return (
    <section className={`${CARD} space-y-4`}>
      <div className="space-y-1">
        <h2 className={SECTION_TITLE}>Email your league</h2>
        <p className="text-sm text-gray-600">
          Goes to everyone who hasn't opted out. One email a day, sent from noreply@league-caddie.com.
        </p>
        <p className="text-sm text-gray-600 tabular-nums">
          {optedIn.length} member{optedIn.length !== 1 ? "s" : ""} will get it.
          {optedOutCount > 0 && ` ${optedOutCount} opted out.`}
        </p>
      </div>

      <form onSubmit={handleSend} className="space-y-4">
        <label className="block space-y-1">
          <span className="flex items-center justify-between text-sm">
            <span className="font-medium text-gray-900">Subject</span>
            <span className="text-gray-600 tabular-nums">{subject.length}/100</span>
          </span>
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value.slice(0, 100))}
            placeholder="e.g. Season update"
            className={INPUT}
            required
          />
        </label>

        <label className="block space-y-1">
          <span className="flex items-center justify-between text-sm">
            <span className="font-medium text-gray-900">Message</span>
            <span className="text-gray-600 tabular-nums">{body.length}/5000</span>
          </span>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value.slice(0, 5000))}
            rows={5}
            placeholder="Write your message"
            className={`${INPUT} py-2 resize-y`}
            required
          />
        </label>

        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {success && (
          <p role="status" className="text-sm font-medium text-green-800">
            Email sent to {success.count} member{success.count !== 1 ? "s" : ""}.
          </p>
        )}

        <button
          type="submit"
          disabled={sendEmail.isPending || optedIn.length === 0 || !subject.trim() || !body.trim()}
          className={BUTTON}
        >
          {sendEmail.isPending ? "Sending…" : "Send email"}
        </button>
      </form>

      {/* Email history */}
      {emailHistory && emailHistory.length > 0 && (
        <div className="pt-2 border-t border-gray-200">
          <button type="button" aria-expanded={showHistory} onClick={() => setShowHistory(!showHistory)} className={TEXT_LINK}>
            {showHistory ? "Hide recent emails" : "Show recent emails"}
          </button>
          {showHistory && (
            <ul className={GROUP}>
              {emailHistory.slice(0, 5).map((e) => (
                <li key={e.id} className="px-4 py-3.5 sm:flex sm:items-baseline sm:justify-between sm:gap-4">
                  <p className="min-w-0 font-medium text-gray-900 break-words">{e.subject}</p>
                  <p className="shrink-0 text-gray-600 tabular-nums">
                    {new Date(e.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}, sent to {e.recipient_count}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
