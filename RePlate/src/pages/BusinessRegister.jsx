import { useState } from "react";
import { registerAccount, friendlyAuthError } from "../services/accountService";
import "../Styles/BusinessRegister.css";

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
  if (form.password.length < 8) {
    errors.password = "Password must be at least 8 characters.";
  }
  return errors;
}

export default function BusinessRegister() {
  const [form, setForm] = useState({
    businessName: "",
    businessType: "restaurant",
    address: "",
    phone: "",
    email: "",
    password: "",
  });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [createdAccount, setCreatedAccount] = useState(null);

  function handleChange(e) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const newErrors = validate(form);
    setErrors(newErrors);
    if (Object.keys(newErrors).length > 0) return;

    setSubmitting(true);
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
      setErrors({ email: friendlyAuthError(err) });
    } finally {
      setSubmitting(false);
    }
  }

  function errorFor(field) {
    if (!errors[field]) return null;
    return (
      <p id={`${field}-error`} className="error" role="alert">
        {errors[field]}
      </p>
    );
  }

  if (createdAccount) {
    return (
      <main className="business-register">
        <div className="success" role="status">
          <h1>Account created!</h1>
          <p>
            Welcome, {createdAccount.businessName}. Your business account is
            ready. You can now list surplus food for people in your community.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="business-register">
      <h1>Create a Business Account</h1>
      <p className="intro">
        Register your restaurant or grocery store to donate surplus food.
      </p>

      <form onSubmit={handleSubmit} noValidate>
        <div className="field">
          <label htmlFor="businessName">Business name</label>
          <input
            id="businessName"
            name="businessName"
            value={form.businessName}
            onChange={handleChange}
            aria-invalid={!!errors.businessName}
            aria-describedby="businessName-error"
          />
          {errorFor("businessName")}
        </div>

        <div className="field">
          <label htmlFor="businessType">Business type</label>
          <select
            id="businessType"
            name="businessType"
            value={form.businessType}
            onChange={handleChange}
          >
            <option value="restaurant">Restaurant</option>
            <option value="grocery">Grocery store</option>
          </select>
        </div>

        <div className="field">
          <label htmlFor="address">Address</label>
          <input
            id="address"
            name="address"
            value={form.address}
            onChange={handleChange}
            aria-invalid={!!errors.address}
            aria-describedby="address-error"
          />
          {errorFor("address")}
        </div>

        <div className="field">
          <label htmlFor="phone">Phone</label>
          <input
            id="phone"
            name="phone"
            type="tel"
            value={form.phone}
            onChange={handleChange}
            aria-invalid={!!errors.phone}
            aria-describedby="phone-error"
          />
          {errorFor("phone")}
        </div>

        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            name="email"
            type="email"
            value={form.email}
            onChange={handleChange}
            aria-invalid={!!errors.email}
            aria-describedby="email-error"
          />
          {errorFor("email")}
        </div>

        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            value={form.password}
            onChange={handleChange}
            aria-invalid={!!errors.password}
            aria-describedby="password-error"
          />
          {errorFor("password")}
        </div>

        <button type="submit" className="submit-button" disabled={submitting}>
          {submitting ? "Creating account..." : "Create account"}
        </button>
      </form>
    </main>
  );
}
