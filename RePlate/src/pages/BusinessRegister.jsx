import { useState } from "react";

export default function BusinessRegister() {
  const [form, setForm] = useState({
    businessName: "",
    businessType: "restaurant",
    address: "",
    phone: "",
    email: "",
    password: "",
  });

  function handleChange(e) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  function handleSubmit(e) {
    e.preventDefault();
    console.log("Business form submitted:", form);
  }

  return (
    <main>
      <h1>Create a Business Account</h1>
      <p>Register your restaurant or grocery store to donate surplus food.</p>

      <form onSubmit={handleSubmit}>
        <label htmlFor="businessName">Business name</label>
        <input id="businessName" name="businessName" value={form.businessName} onChange={handleChange} />

        <label htmlFor="businessType">Business type</label>
        <select id="businessType" name="businessType" value={form.businessType} onChange={handleChange}>
          <option value="restaurant">Restaurant</option>
          <option value="grocery">Grocery store</option>
        </select>

        <label htmlFor="address">Address</label>
        <input id="address" name="address" value={form.address} onChange={handleChange} />

        <label htmlFor="phone">Phone</label>
        <input id="phone" name="phone" type="tel" value={form.phone} onChange={handleChange} />

        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" value={form.email} onChange={handleChange} />

        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" value={form.password} onChange={handleChange} />

        <button type="submit">Create account</button>
      </form>
    </main>
  );
}