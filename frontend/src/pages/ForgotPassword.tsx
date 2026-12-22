import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { authApi } from "../api/endpoints";
import { AuthCard, AuthError, AuthField } from "../components/AuthCard";
import { BUTTON, TEXT_LINK } from "../styles";
import { RESET_TOKEN_EXPIRE_HOURS } from "../utils";

export function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Reset your password — League Caddie";
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await authApi.forgotPassword(email);
      setSubmitted(true);
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 429) {
        setError("Too many requests. Please wait an hour before trying again.");
      } else {
        setError("Something went wrong. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthCard
      title={submitted ? "Check your email" : "Reset your password"}
      intro={
        <span role="status" className="break-words">
          {/* Always the same, whether or not the email has an account */}
          {submitted ? (
            <>
              If there's an account for <strong className="font-semibold">{email}</strong>, we've sent a reset link. It works
              for {RESET_TOKEN_EXPIRE_HOURS} hour{RESET_TOKEN_EXPIRE_HOURS !== 1 ? "s" : ""}.
            </>
          ) : (
            "Enter your email and we'll send you a link."
          )}
        </span>
      }
    >
      {!submitted && (
        <form onSubmit={handleSubmit} className="space-y-4">
          <AuthField
            id="email"
            label="Email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          {error && <AuthError>{error}</AuthError>}

          <button type="submit" disabled={loading} className={`${BUTTON} w-full`}>
            {loading ? "Sending…" : "Send reset link"}
          </button>
        </form>
      )}
      <Link to="/login" className={`${TEXT_LINK} -my-3`}>
        Back to sign in
      </Link>
    </AuthCard>
  );
}
