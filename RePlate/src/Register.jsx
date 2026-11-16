import { useState } from "react";
import { createUserWithEmailAndPassword } from "firebase/auth";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "./firebase";
import "./Register.css";

function generateVerificationCode() {
  return "RPL-" + crypto.randomUUID().slice(0, 8).toUpperCase();
}

function Register({ setPage }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");

  const handleRegister = async (e) => {
    e.preventDefault();
    setError("");
    setMessage("");

    try {
      const userCredential = await createUserWithEmailAndPassword(
        auth,
        email,
        password,
      );

      const user = userCredential.user;
      const code = generateVerificationCode();

      await setDoc(doc(db, "users", user.uid), {
        name: name,
        email: email,
        dateOfBirth: dateOfBirth,
        role: "recipient",
        verificationCode: code,
        eligibilityStatus: "pending",
        createdAt: serverTimestamp(),
      });

      setVerificationCode(code);
      setMessage("Account created successfully!");

      setTimeout(() => {
        setPage("eligibility");
      }, 1000);

    } catch (error) {
      setError(error.message);
    }
  };

  return (
    <div className="login-container">
      <h2>Create Recipient Account</h2>

      <form onSubmit={handleRegister}>
        <input
          type="text"
          placeholder="Full Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />

        <input
          type="date"
          id="dateOfBirth"
          value={dateOfBirth}
          onChange={(e) => setDateOfBirth(e.target.value)}
          max={new Date().toLocaleDateString("en-CA")}
          required
        />

        <input
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />

        <input
          type="password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={6}
          required
        />

        <button type="submit">Create Account</button>
      </form>

      {error && <p role="alert">{error}</p>}
      {message && <p>{message}</p>}

      {verificationCode && (
        <div className="verification-container">
          <h3>Registration Successful!</h3>

          <p>Your unique verification code is:</p>

          <h2>{verificationCode}</h2>

          <p>
            Save this code. You will need it to complete your eligibility form.
          </p>
        </div>
      )}
    </div>
  );
}

export default Register;
