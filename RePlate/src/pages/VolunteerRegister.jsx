import { useState } from "react";
import { registerAccount, friendlyAuthError } from "../services/accountService";
import { validatePassword, PASSWORD_HINT } from "../services/passwordPolicy";
import "../Register.css";
import "./VolunteerRegister.css";

function validate(form) {
  const errors = {};
  if (!form.fullName.trim()) {
    errors.fullName = "Please enter your full name.";
  }
  if (!/^\S+@\S+\.\S+$/.test(form.email)) {
    errors.email = "Please enter a valid email address.";
  }
  if (form.phone.replace(/\D/g, "").length < 10) {
    errors.phone = "Please enter a valid phone number (at least 10 digits).";
  }
  if (!form.area.trim()) {
    errors.area = "Please enter the area where you can deliver.";
  }
  // US42: shared password rule
  const passwordError = validatePassword(form.password, form.email);
  if (passwordError) {
    errors.password = passwordError;
  }
  return errors;
}

export default function VolunteerRegister({ setPage }) {
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    area: "",
    password: "",
  });
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState("");
  const [loading, setLoading] = useState(false);
  const [createdAccount, setCreatedAccount] = useState(null);

  function handleChange(e) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitError("");
    const newErrors = validate(form);
    setErrors(newErrors);
    if (Object.keys(newErrors).length > 0) return;

    setLoading(true);
    try {
      const account = await registerAccount({
        email: form.email.trim(),
        password: form.password,
        role: "volunteer",
        name: form.fullName.trim(),
        phone: form.phone.trim(),
        area: form.area.trim(),
        // Volunteers must be approved by an admin before accepting deliveries (US24)
        status: "pending",
      });
      setCreatedAccount(account);
    } catch (err) {
      console.error("Volunteer sign-up failed:", err.code);
      setSubmitError(friendlyAuthError(err));
    } finally {
      setLoading(false);
    }
  }

  function errorFor(field) {
    if (!errors[field]) return null;
    return (
      <p id={`${field}-error`} className="field-error" role="alert">
        {errors[field]}
      </p>
    );
  }

  return (
    <div className="register-page">
      <div className="register-card">
        {!createdAccount ? (
          <>
            <div className="register-header">
              <div className="register-icon" aria-hidden="true">
                <i className="bi bi-person-heart"></i>
              </div>
              <h1>Become a volunteer</h1>
              <p>Help deliver food to people in your community.</p>
            </div>

            <form onSubmit={handleSubmit} className="register-form" noValidate>
              <div className="form-group">
                <label htmlFor="fullName">Full name</label>
                <input id="fullName" name="fullName" type="text"
                  placeholder="Enter your full name"
                  value={form.fullName} onChange={handleChange}
                  aria-invalid={!!errors.fullName} aria-describedby="fullName-error" />
                {errorFor("fullName")}
              </div>

              <div className="form-group">
                <label htmlFor="email">Email address</label>
                <input id="email" name="email" type="email"
                  placeholder="you@example.com"
                  value={form.email} onChange={handleChange}
                  aria-invalid={!!errors.email} aria-describedby="email-error" />
                {errorFor("email")}
              </div>

              <div className="form-group">
                <label htmlFor="phone">Phone</label>
                <input id="phone" name="phone" type="tel"
                  placeholder="(212) 555-0147"
                  value={form.phone} onChange={handleChange}
                  aria-invalid={!!errors.phone} aria-describedby="phone-error" />
                {errorFor("phone")}
              </div>

              <div className="form-group">
                <label htmlFor="area">Delivery area</label>
                <input id="area" name="area" type="text"
                  placeholder="Neighborhood or ZIP code"
                  value={form.area} onChange={handleChange}
                  aria-invalid={!!errors.area} aria-describedby="area-error" />
                {errorFor("area")}
              </div>

              <div className="form-group">
                <label htmlFor="password">Password</label>
                <input id="password" name="password" type="password"
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                  value={form.password} onChange={handleChange}
                  aria-invalid={!!errors.password} aria-describedby="password-hint password-error" />
                <span id="password-hint" className="input-hint">{PASSWORD_HINT}</span>
                {errorFor("password")}
              </div>

              {submitError && (
                <p className="register-error" role="alert">{submitError}</p>
              )}

              <button type="submit" className="register-button" disabled={loading}>
                {loading ? "Creating account..." : "Sign up to volunteer →"}
              </button>
            </form>

            <p className="register-footer">
              Already have an account?{" "}
              <button type="button" className="register-login-link"
                onClick={() => setPage?.("login")}>
                Log in
              </button>
            </p>
          </>
        ) : (
          <div className="register-success" role="status">
            <div className="success-icon" aria-hidden="true">✓</div>
            <h2>Thank you for signing up!</h2>
            <p>Welcome to RePlate, {createdAccount.name}.</p>
            <div className="approval-note">
              Your volunteer account is waiting for approval. Once an administrator
              approves it, you'll be able to accept delivery requests.
            </div>
            <button type="button" className="register-button"
              onClick={() => setPage?.("home")}>
              Back to home →
            </button>
          </div>
        )}
      </div>
    </div>
  );
}