import { useState } from "react";
import { createUserWithEmailAndPassword } from "firebase/auth";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "./firebase";
import { validatePassword, PASSWORD_HINT } from "./services/passwordPolicy";
import "./Register.css";

function generateVerificationCode() {
  return "RPL-" + crypto.randomUUID().slice(0, 8).toUpperCase();
}

function Register({ setPage }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [error, setError] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [loading, setLoading] = useState(false);

  const handleRegister = async (e) => {
    e.preventDefault();
    setError("");

    // US42: same password rule as business and volunteer sign-up
    const passwordError = validatePassword(password, email);
    if (passwordError) {
      setError(passwordError);
      return;
    }

    setLoading(true);

    try {
      const userCredential = await createUserWithEmailAndPassword(
        auth,
        email,
        password,
      );

      const user = userCredential.user;
      const code = generateVerificationCode();

      await setDoc(doc(db, "users", user.uid), {
        name: name.trim(),
        email: user.email,
        dateOfBirth,
        role: "recipient",
        verificationCode: code,
        eligibilityStatus: "pending",
        createdAt: serverTimestamp(),
      });

      setVerificationCode(code);
    } catch (error) {
      setError(error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="register-page">
      <div className="register-card">
        {!verificationCode ? (
          <>
            <div className="register-header">
              <div className="register-icon" aria-hidden="true">♡</div>

              <h1>Join our community</h1>

              <p>Create your account and get connected to food assistance.</p>
            </div>

            <form onSubmit={handleRegister} className="register-form">
              <div className="form-group">
                <label htmlFor="fullName">Full name</label>
                <input
                  id="fullName"
                  type="text"
                  placeholder="Enter your full name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="dateOfBirth">Date of birth</label>
                <input
                  id="dateOfBirth"
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  max={new Date().toLocaleDateString("en-CA")}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="email">Email address</label>
                <input
                  id="email"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="password">Password</label>
                <input
                  id="password"
                  type="password"
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={8}
                  aria-describedby="password-hint"
                  required
                />
                <span id="password-hint" className="input-hint">{PASSWORD_HINT}</span>
              </div>

              {error && (
                <p className="register-error" role="alert">
                  {error}
                </p>
              )}

              <button
                type="submit"
                className="register-button"
                disabled={loading}
              >
                {loading ? "Creating account..." : "Create my account →"}
              </button>
            </form>

            <p className="register-footer">
              Already have an account?{" "}
              <button
                type="button"
                className="register-login-link"
                onClick={() => setPage?.("login")}
              >
                Log in
              </button>
            </p>
          </>
        ) : (
          <div className="register-success" role="status">
            <div className="success-icon" aria-hidden="true">✓</div>

            <h2>You're all signed up!</h2>

            <p>
              Welcome to RePlate! Your account has been created successfully.
            </p>

            <div className="verification-box">
              <span>Your verification code</span>
              <h2>{verificationCode}</h2>
            </div>

            <p className="verification-note">
              Save this code. You'll need it to complete your eligibility
              verification.
            </p>

            <button
              type="button"
              className="register-button"
              onClick={() => setPage?.("eligibility")}
            >
              Continue to verification →
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default Register;