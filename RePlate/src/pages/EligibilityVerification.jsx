import { useState } from "react";
import {
  checkEligibility,
  validateEligibilityInput,
} from "../domain/eligibility";
import { saveEligibilityResult } from "../services/eligibilityService";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase";
import "./EligibilityVerification.css";

const EMPTY_FORM = {
  verificationCode: "",
  lastName: "",
  dateOfBirth: "",
};

export default function EligibilityVerification({ userId, role, setPage }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [result, setResult] = useState(null);
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function handleChange(event) {
    setForm({ ...form, [event.target.name]: event.target.value });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setResult(null);
    setSubmitError("");

    const newErrors = validateEligibilityInput(form);
    setErrors(newErrors);

    if (Object.keys(newErrors).length > 0) return;

    if (!userId || role !== "recipient") {
      setSubmitError("Sign in with a recipient account to verify eligibility.");
      return;
    }

    setSubmitting(true);

    try {
      const userRef = doc(db, "users", userId);
      const userSnapshot = await getDoc(userRef);

      if (!userSnapshot.exists()) {
        setSubmitError("User account not found.");
        return;
      }

      const userData = userSnapshot.data();

      if (
        form.verificationCode.trim().toUpperCase() !== userData.verificationCode
      ) {
        setSubmitError("Invalid verification code.");
        return;
      }

      const eligibilityResult = {
        status: "pending-review",
        eligibilityTypes: [],
        message:
          "Your verification code was accepted. " +
          "Your eligibility application is pending review.",
      };

      await saveEligibilityResult(userId, eligibilityResult);

      setResult(eligibilityResult);

      setTimeout(() => {
        setPage("browse");
      }, 2000);
    } catch (error) {
      console.error("Eligibility verification error:", error);

      setSubmitError(`Verification failed: ${error.code || error.message}`);
    } finally {
      setSubmitting(false);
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
    <div className="eligibility-page">
      <section className="eligibility-card" aria-labelledby="eligibility-title">
        {/* HEADER */}
        <div className="eligibility-header">
          <div className="eligibility-icon">
            <i className="bi bi-shield-check"></i>
          </div>

          <h2 id="eligibility-title">Verify Your Eligibility</h2>

          <p>
            Enter the unique verification code you received when registering for
            RePlate. Your application will be submitted for eligibility review.
          </p>
        </div>

        {/* DEMO RECORDS */}
        <details className="demo-records">
          <summary>Show demo records</summary>

          <ul>
            <li>Verified: RPL-1001, Rivera, 1988-04-12</li>
            <li>Not eligible: RPL-1015, Walker, 1980-06-23</li>
          </ul>
        </details>

        {/* ELIGIBILITY FORM */}
        <form className="eligibility-form" onSubmit={handleSubmit} noValidate>
          {/* VERIFICATION CODE */}
          <div className="form-field">
            <label htmlFor="verificationCode">Verification code</label>

            <input
              id="verificationCode"
              name="verificationCode"
              type="text"
              placeholder="RPL-XXXXXXXX"
              autoComplete="off"
              value={form.verificationCode}
              onChange={handleChange}
              aria-invalid={Boolean(errors.verificationCode)}
              aria-describedby={
                errors.verificationCode ? "verificationCode-error" : undefined
              }
            />

            {errorFor("verificationCode")}
          </div>

          {/* LAST NAME */}
          <div className="form-field">
            <label htmlFor="eligibilityLastName">Last name</label>

            <input
              id="eligibilityLastName"
              name="lastName"
              type="text"
              placeholder="Enter your last name"
              autoComplete="family-name"
              value={form.lastName}
              onChange={handleChange}
              aria-invalid={Boolean(errors.lastName)}
              aria-describedby={errors.lastName ? "lastName-error" : undefined}
            />

            {errorFor("lastName")}
          </div>

          {/* DATE OF BIRTH */}
          <div className="form-field">
            <label htmlFor="dateOfBirth">Date of birth</label>

            <input
              id="dateOfBirth"
              name="dateOfBirth"
              type="date"
              autoComplete="bday"
              value={form.dateOfBirth}
              onChange={handleChange}
              aria-invalid={Boolean(errors.dateOfBirth)}
              aria-describedby={
                errors.dateOfBirth ? "dateOfBirth-error" : undefined
              }
            />

            {errorFor("dateOfBirth")}
          </div>

          {/* SUBMIT BUTTON */}
          <button
            type="submit"
            className="eligibility-submit"
            disabled={submitting}
          >
            {submitting ? "Checking..." : "Check eligibility"}
          </button>
        </form>

        {/* ERROR MESSAGE */}
        {submitError && (
          <p className="status-message status-error" role="alert">
            {submitError}
          </p>
        )}

        {/* ELIGIBILITY RESULT */}
        {result && (
          <div
            className={`status-message status-${result.status}`}
            role="status"
            aria-live="polite"
          >
            <strong>
              {result.status === "verified" && "Verified"}
              {result.status === "pending-review" && "Pending manual review"}
              {result.status === "not-eligible" && "Not currently eligible"}
            </strong>

            <p>{result.message}</p>
          </div>
        )}
      </section>
    </div>
  );
}
