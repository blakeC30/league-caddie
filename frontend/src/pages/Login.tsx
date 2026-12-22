import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { GoogleLogin } from "@react-oauth/google";
import { useAuth } from "../hooks/useAuth";
import { AuthCard, AuthError, AuthField } from "../components/AuthCard";
import { BUTTON, BUTTON_SECONDARY, FOCUS, TEXT_LINK } from "../styles";

const INLINE_LINK = `font-medium text-green-800 underline underline-offset-4 rounded-lg ${FOCUS}`;

export function Login() {
  const { login, loginWithGoogle } = useAuth();
  const [searchParams] = useSearchParams();
  const next = searchParams.get("next");
  const invited = !!next?.startsWith("/join/");
  const registerHref = next ? `/register?next=${encodeURIComponent(next)}` : "/register";
  const sessionExpired = searchParams.get("session_expired") === "1";
  const [email, setEmail] = useState("");

  useEffect(() => {
    document.title = "Sign in — League Caddie";
  }, []);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) {
      setError("Please enter your email address.");
      return;
    }
    if (!password) {
      setError("Please enter your password.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      await login(email, password);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setError(msg ?? "Invalid email or password.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthCard art title={invited ? "Sign in to see your invite" : "Sign in"}>
      {invited && (
        <p className="text-sm text-gray-600">
          New to League Caddie? Create a free account and you'll come straight back to your invite.
        </p>
      )}

      {sessionExpired && (
        <p className="text-sm text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-4 py-3">
          You've been signed out. Sign in again to continue.
        </p>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <AuthField
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <div>
          <AuthField
            id="password"
            label="Password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Link to="/forgot-password" className={TEXT_LINK}>
            Forgot your password?
          </Link>
        </div>

        {error && <AuthError>{error}</AuthError>}

        <button type="submit" disabled={loading} className={`${BUTTON} w-full`}>
          {loading ? "Signing in…" : "Sign in"}
        </button>
        {invited && (
          <Link to={registerHref} className={`${BUTTON_SECONDARY} w-full`}>
            Create account
          </Link>
        )}
      </form>

      <div className="flex items-center gap-3 text-sm text-gray-600">
        <hr className="flex-1 border-gray-200" />
        or
        <hr className="flex-1 border-gray-200" />
      </div>

      <div className="flex justify-center">
        <GoogleLogin
          onSuccess={(cred) => {
            if (cred.credential) loginWithGoogle(cred.credential).catch(() => setError("Google sign-in failed."));
          }}
          onError={() => setError("Google sign-in failed.")}
          width="100%"
        />
      </div>

      <p className="text-sm text-gray-600">
        By signing in, with Google or your email, you agree to our{" "}
        <Link to="/terms" target="_blank" className={INLINE_LINK}>
          Terms of Service
        </Link>{" "}
        and{" "}
        <Link to="/privacy" target="_blank" className={INLINE_LINK}>
          Privacy Policy
        </Link>
        .
      </p>

      {!invited && (
        <p className="text-sm text-gray-600">
          New here?{" "}
          <Link to={registerHref} className={TEXT_LINK}>
            Create an account
          </Link>
        </p>
      )}
    </AuthCard>
  );
}
