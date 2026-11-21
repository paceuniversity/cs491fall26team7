import { useState } from "react";
import { sendPasswordResetEmail } from "firebase/auth";
import { auth } from "../firebase";
import "./ForgotPassword.css";

export default function ForgotPassword({ setPage }) {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);

    try {
      await sendPasswordResetEmail(auth, email.trim());

      setMessage(
        "If an account exists with this email, you will receive a password reset link shortly.",
      );
    } catch (err) {
      console.error("Password reset error:", err.code);

      if (err.code === "auth/invalid-email") {
        setError("Please enter a valid email address.");
      } else {
        setError(
          "Unable to send the reset email right now. Please try again later.",
        );
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="forgot-password-page">
      <div className="forgot-password-card">
        <div className="forgot-password-icon">
          <i className="bi bi-lock"></i>
        </div>

        <h1>Forgot Password?</h1>

        <p>
          Enter your email address and we'll send you a link to reset your
          password.
        </p>

        <form onSubmit={handleResetPassword}>
          <div className="forgot-password-field">
            <label htmlFor="reset-email">Email Address</label>

            <input
              id="reset-email"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </div>

          {message && (
            <p className="reset-success" role="status">
              {message}
            </p>
          )}

          {error && (
            <p className="reset-error" role="alert">
              {error}
            </p>
          )}

          <button type="submit" className="reset-button" disabled={loading}>
            {loading ? "Sending..." : "Send Reset Link"}
          </button>
        </form>

        <button
          type="button"
          className="back-to-login"
          onClick={() => setPage("login")}
        >
          ← Back to Login
        </button>
      </div>
    </div>
  );
}
