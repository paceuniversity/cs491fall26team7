import { useState } from "react";

export default function VolunteerRegister() {
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    area: "",
    password: "",
  });

  function handleChange(e) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  function handleSubmit(e) {
    e.preventDefault();
    console.log("Volunteer form submitted:", form);
  }

  return (
    <main>
      <h1>Become a Volunteer</h1>
      <p>Sign up to help deliver food to people in your community.</p>

      <form onSubmit={handleSubmit}>
        <label htmlFor="fullName">Full name</label>
        <input id="fullName" name="fullName" value={form.fullName} onChange={handleChange} />

        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" value={form.email} onChange={handleChange} />

        <label htmlFor="phone">Phone</label>
        <input id="phone" name="phone" type="tel" value={form.phone} onChange={handleChange} />

        <label htmlFor="area">Area you can deliver in (neighborhood or ZIP code)</label>
        <input id="area" name="area" value={form.area} onChange={handleChange} />

        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" value={form.password} onChange={handleChange} />

        <button type="submit">Sign up</button>
      </form>
    </main>
  );
}