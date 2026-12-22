import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { authApi, usersApi } from "../api/endpoints";
import { useAuthStore } from "../store/authStore";
import { AuthCard, AuthError, AuthField } from "../components/AuthCard";
import { BUTTON, TEXT_LINK } from "../styles";

export function ResetPassword() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");
  const navigate = useNavigate();

  const [newPassword, setNewPassword] = useState("");

  useEffect(() => {
    document.title = "Choose a new password — League Caddie";
  }, []);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [expired, setExpired] = useState(false);

  // Without a working token there is nothing to do here but ask for a new link.
  if (!token || expired) {
    return (
      <AuthCard
        tone="redo"
        title="This reset link doesn't work"
        intro={`${token ? "It's invalid or has expired." : "Part of the link is missing."} Ask for a new one and we'll email it to you.`}
      >
        <div>
          <Link to="/forgot-password" className={`${BUTTON} w-full`}>
            Get a new link
          </Link>
          <Link to="/login" className={`${TEXT_LINK} mt-2 -mb-3`}>
            Back to sign in
          </Link>
        </div>
      </AuthCard>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords don't match.");
      return;
    }

    setLoading(true);
    try {
      const { access_token } = await authApi.resetPassword(token!, newPassword);
      // Set token first so the me() request can attach it as a Bearer header.
      useAuthStore.getState().setToken(access_token);
      const me = await usersApi.me();
      useAuthStore.getState().setAuth(me, access_token);
      navigate("/leagues");
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 400) {
        setExpired(true);
      } else {
        setError("Something went wrong. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthCard title="Choose a new password">
      <form onSubmit={handleSubmit} className="space-y-4">
        <AuthField
          id="new-password"
          label="New password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          hint="At least 8 characters."
          required
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
        />
        <AuthField
          id="confirm-password"
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          required
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
        />

        {error && <AuthError>{error}</AuthError>}

        <button type="submit" disabled={loading} className={`${BUTTON} w-full`}>
          {loading ? "Saving…" : "Save and sign in"}
        </button>
      </form>
      <Link to="/login" className={`${TEXT_LINK} -my-3`}>
        Back to sign in
      </Link>
    </AuthCard>
  );
}
