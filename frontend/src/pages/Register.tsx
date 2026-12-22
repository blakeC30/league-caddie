import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { GoogleLogin } from "@react-oauth/google";
import { useAuth } from "../hooks/useAuth";
import { AuthCard, AuthError, AuthField } from "../components/AuthCard";
import { BUTTON, FOCUS, TEXT_LINK } from "../styles";

const INLINE_LINK = `font-medium text-green-800 underline underline-offset-4 rounded-lg ${FOCUS}`;

export function Register() {
  const { register, loginWithGoogle } = useAuth();
  const [searchParams] = useSearchParams();
  const next = searchParams.get("next");
  const invited = !!next?.startsWith("/join/");
  const [email, setEmail] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");

  useEffect(() => {
    document.title = "Create account — League Caddie";
  }, []);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState("");
  // Shown beside the Google button, which is a long way above the form's own errors on a phone.
  const [googleError, setGoogleError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!firstName.trim()) {
      setError("Please enter your first name.");
      return;
    }
    if (!lastName.trim()) {
      setError("Please enter your last name.");
      return;
    }
    if (!displayName.trim()) {
      setError("Please enter a display name.");
      return;
    }
    if (!email.trim()) {
      setError("Please enter your email address.");
      return;
    }
    if (!password) {
      setError("Please enter a password.");
      return;
    }
    if (password.length < 8) {
      setError("Your password needs at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setError("");
    setGoogleError("");
    setLoading(true);
    try {
      await register(email, password, displayName, firstName, lastName);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setError(msg ?? "Your account wasn't created. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthCard
      title={invited ? "Create an account to join" : "Create your account"}
      intro={invited ? "It's free. Next you'll go back to your invite." : "It's free. You only pay if you start a league."}
    >
      <div className="flex justify-center">
        <GoogleLogin
          onSuccess={(cred) => {
            if (cred.credential) loginWithGoogle(cred.credential).catch(() => setGoogleError("Google sign-in failed."));
          }}
          onError={() => setGoogleError("Google sign-in failed.")}
          text="signup_with"
          width="100%"
        />
      </div>
      {googleError && <AuthError>{googleError}</AuthError>}

      <div className="flex items-center gap-3 text-sm text-gray-600">
        <hr className="flex-1 border-gray-200" />
        or use your email
        <hr className="flex-1 border-gray-200" />
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <AuthField
            id="firstName"
            label="First name"
            type="text"
            autoComplete="given-name"
            maxLength={50}
            hint={firstName.length >= 40 ? `${firstName.length}/50` : undefined}
            required
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
          />
          <AuthField
            id="lastName"
            label="Last name"
            type="text"
            autoComplete="family-name"
            maxLength={50}
            hint={lastName.length >= 40 ? `${lastName.length}/50` : undefined}
            required
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
          />
        </div>
        <AuthField
          id="displayName"
          label="Display name"
          type="text"
          autoComplete="nickname"
          maxLength={50}
          hint={`The name your league sees in the standings.${displayName.length >= 40 ? ` ${displayName.length}/50` : ""}`}
          required
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
        />
        <AuthField
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <AuthField
          id="password"
          label="Password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          hint={`At least 8 characters.${password.length > 0 && password.length < 8 ? ` ${8 - password.length} more needed.` : ""}`}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <AuthField
          id="confirmPassword"
          label="Confirm password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
        />

        {error && <AuthError>{error}</AuthError>}

        <button type="submit" disabled={loading} className={`${BUTTON} w-full`}>
          {loading ? "Creating account…" : "Create account"}
        </button>
      </form>

      <p className="text-sm text-gray-600">
        By creating an account, with Google or your email, you agree to our{" "}
        <Link to="/terms" target="_blank" className={INLINE_LINK}>
          Terms of Service
        </Link>{" "}
        and{" "}
        <Link to="/privacy" target="_blank" className={INLINE_LINK}>
          Privacy Policy
        </Link>
        .
      </p>

      <p className="-my-3 text-sm text-gray-600">
        Already have an account?{" "}
        <Link to={next ? `/login?next=${encodeURIComponent(next)}` : "/login"} className={TEXT_LINK}>
          Sign in
        </Link>
      </p>
    </AuthCard>
  );
}
