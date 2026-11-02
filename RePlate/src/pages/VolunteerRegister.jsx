import { useState } from "react";
import { registerAccount, friendlyAuthError } from "../services/accountService";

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
  if (form.password.length < 8) {
    errors.password = "Password must be at least 8 characters.";
  }
  return errors;
}

export default function VolunteerRegister() {
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    area: "",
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
      <main>
        <h1>Thank you for signing up!</h1>
        <p role="status">
          Welcome, {createdAccount.name}. Your volunteer account was created and is
          waiting for approval. Once an administrator approves it, you'll be able to
          accept delivery requests.
        </p>
      </main>
    );
  }

  return (
    <main>
      <h1>Become a Volunteer</h1>
      <p>Sign up to help deliver food to people in your community.</p>

      <form onSubmit={handleSubmit} noValidate>
        <label htmlFor="fullName">Full name</label>
        <input id="fullName" name="fullName" value={form.fullName} onChange={handleChange}
          aria-invalid={!!errors.fullName} aria-describedby="fullName-error" />
        {errorFor("fullName")}

        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" value={form.email} onChange={handleChange}
          aria-invalid={!!errors.email} aria-describedby="email-error" />
        {errorFor("email")}

        <label htmlFor="phone">Phone</label>
        <input id="phone" name="phone" type="tel" value={form.phone} onChange={handleChange}
          aria-invalid={!!errors.phone} aria-describedby="phone-error" />
        {errorFor("phone")}

        <label htmlFor="area">Area you can deliver in (neighborhood or ZIP code)</label>
        <input id="area" name="area" value={form.area} onChange={handleChange}
          aria-invalid={!!errors.area} aria-describedby="area-error" />
        {errorFor("area")}

        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" value={form.password} onChange={handleChange}
          aria-invalid={!!errors.password} aria-describedby="password-error" />
        {errorFor("password")}

        <button type="submit" disabled={submitting}>
          {submitting ? "Creating account..." : "Sign up"}
        </button>
      </form>
    </main>
  );
}