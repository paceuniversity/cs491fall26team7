import { useState } from "react";
import { signInWithEmailAndPassword } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "./firebase";
import "./Login.css";

function Login({ setPage }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    setMessage("");

    try {
      const userCredential = await signInWithEmailAndPassword(
        auth,
        email,
        password,
      );

      const user = userCredential.user;

      const userDoc = await getDoc(doc(db, "users", user.uid));

      if (!userDoc.exists()) {
        throw new Error("User profile not found.");
      }

      const userData = userDoc.data();

      if (userData.role === "admin") {
        setPage("admin");
      } else if (userData.role === "business") {
        setPage("business-dashboard");
      } else if (userData.role === "recipient") {
        setPage("browse");
      } else if (userData.role === "volunteer") {
        // US26: volunteers finish training first, then see deliveries
        setPage(
          userData.trainingCompleted ? "volunteer-deliveries" : "volunteer-training",
        );
      } else {
        setPage("home");
      }
    } catch (error) {
      setError(error.message);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-header">
          <div className="login-icon">♡</div>

          <h1>Welcome back!</h1>

          <p>We're happy to see you again. Log in to continue with RePlate.</p>
        </div>

        <form onSubmit={handleLogin} className="login-form">
          <div className="login-form-group">
            <label htmlFor="login-email">Email address</label>

            <input
              id="login-email"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="login-form-group">
            <label htmlFor="login-password">Password</label>

            <input
              id="login-password"
              type="password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          {error && (
            <p className="login-error" role="alert">
              {error}
            </p>
          )}
          <button
            type="button"
            className="forgot-password-link"
            onClick={() => setPage("forgot-password")}
          >
            Forgot Password?
          </button>
          <button className="login-button" type="submit">
            Log in →
          </button>
        </form>

        <p className="login-footer">
          New to RePlate?{" "}
          <button
            type="button"
            className="login-register-link"
            onClick={() => setPage("register")}
          >
            Create an account
          </button>
        </p>
      </div>
    </div>
  );
}

export default Login;