import { useState } from "react";
import { registerAccount, friendlyAuthError } from "../services/accountService";
import { validatePassword, PASSWORD_HINT } from "../services/passwordPolicy";
import "../Register.css";
import "./BusinessRegister.css";

function validate(form) {
  const errors = {};
  if (!form.businessName.trim()) {
    errors.businessName = "Please enter your business name.";
  }
  if (!form.address.trim()) {
    errors.address = "Please enter your business address.";
  }
  if (form.phone.replace(/\D/g, "").length < 10) {
    errors.phone = "Please enter a valid phone number (at least 10 digits).";
  }
  if (!/^\S+@\S+\.\S+$/.test(form.email)) {
    errors.email = "Please enter a valid email address.";
  }
  // US42: shared password rule
  const passwordError = validatePassword(form.password, form.email);
  if (passwordError) {
    errors.password = passwordError;
  }
  return errors;
}

export default function BusinessRegister({ setPage }) {
  const [form, setForm] = useState({
    businessName: "",
    businessType: "restaurant",
    address: "",
    phone: "",
    email: "",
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
        role: "business",
        businessName: form.businessName.trim(),
        businessType: form.businessType,
        address: form.address.trim(),
        phone: form.phone.trim(),
      });
      setCreatedAccount(account);
    } catch (err) {
      console.error("Business sign-up failed:", err.code);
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
                <i className="bi bi-shop"></i>
              </div>
              <h1>Register your business</h1>
              <p>Donate your surplus food to people in your community.</p>
            </div>

            <form onSubmit={handleSubmit} className="register-form" noValidate>
              <div className="form-group">
                <label htmlFor="businessName">Business name</label>
                <input id="businessName" name="businessName" type="text"
                  placeholder="e.g. Green Leaf Café"
                  value={form.businessName} onChange={handleChange}
                  aria-invalid={!!errors.businessName} aria-describedby="businessName-error" />
                {errorFor("businessName")}
              </div>

              <div className="form-group">
                <label htmlFor="businessType">Business type</label>
                <select id="businessType" name="businessType"
                  value={form.businessType} onChange={handleChange}>
                  <option value="restaurant">Restaurant</option>
                  <option value="grocery">Grocery store</option>
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="address">Address</label>
                <input id="address" name="address" type="text"
                  placeholder="Street, city, state"
                  value={form.address} onChange={handleChange}
                  aria-invalid={!!errors.address} aria-describedby="address-error" />
                {errorFor("address")}
              </div>

              <div className="form-group">
                <label htmlFor="phone">Phone</label>
                <input id="phone" name="phone" type="tel"
                  placeholder="(212) 555-0199"
                  value={form.phone} onChange={handleChange}
                  aria-invalid={!!errors.phone} aria-describedby="phone-error" />
                {errorFor("phone")}
              </div>

              <div className="form-group">
                <label htmlFor="email">Email address</label>
                <input id="email" name="email" type="email"
                  placeholder="you@business.com"
                  value={form.email} onChange={handleChange}
                  aria-invalid={!!errors.email} aria-describedby="email-error" />
                {errorFor("email")}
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
                {loading ? "Creating account..." : "Create business account →"}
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
            <h2>Your business is registered!</h2>
            <p>
              Welcome to RePlate, {createdAccount.businessName}. You can now list
              surplus food for people in your community.
            </p>
            <button type="button" className="register-button"
              onClick={() => setPage?.("business-dashboard")}>
              Go to my dashboard →
            </button>
          </div>
        )}
      </div>
    </div>
  );
}