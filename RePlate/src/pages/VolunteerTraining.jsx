import { useState } from "react";
import { markTrainingCompleted, PASSING_SCORE } from "../services/trainingService";
import "../Register.css";

// US26: volunteers read short training sections and pass a quiz
// before they can accept deliveries.
const SECTIONS = [
  {
    title: "Before you start",
    text: "New volunteer accounts are reviewed by a RePlate administrator. You can accept deliveries only after an administrator approves your account and you pass this training.",
  },
  {
    title: "Food safety",
    text: "Pick up food during the listed pickup window. Keep cold food in an insulated bag or cooler, and never deliver food that looks or smells spoiled.",
  },
  {
    title: "Respecting recipients",
    text: "Be polite and on time. A recipient's address and contact details are private: use them only for that delivery and never share them.",
  },
  {
    title: "Completing a delivery",
    text: "Update the delivery status when you pick up and drop off food, so recipients and businesses know where their food is.",
  },
  {
    title: "If something goes wrong",
    text: "If food is missing, unsafe, or you can't complete a delivery, report it in the app instead of guessing.",
  },
];

const QUESTIONS = [
  {
    id: "q1",
    question: "Before you can accept deliveries, your account must be:",
    options: ["Approved by an administrator", "At least one week old", "Linked to a business"],
    answer: 0,
  },
  {
    id: "q2",
    question: "How should you carry cold food?",
    options: ["In a regular bag", "In an insulated bag or cooler", "It doesn't matter"],
    answer: 1,
  },
  {
    id: "q3",
    question: "What can you do with a recipient's address?",
    options: ["Share it with friends", "Save it for later", "Use it only for that delivery"],
    answer: 2,
  },
  {
    id: "q4",
    question: "The food looks spoiled when you pick it up. What should you do?",
    options: ["Deliver it anyway", "Don't deliver it and report the issue", "Throw it away and say nothing"],
    answer: 1,
  },
  {
    id: "q5",
    question: "What should you do after dropping off the food?",
    options: ["Update the delivery status", "Nothing", "Call the business"],
    answer: 0,
  },
];

export default function VolunteerTraining({ profile, onComplete }) {
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  if (profile?.role !== "volunteer") {
    return (
      <div className="register-page">
        <div className="register-card">
          <p>Volunteer training is only available to volunteer accounts. Please log in as a volunteer.</p>
        </div>
      </div>
    );
  }

  if (profile.trainingCompleted || result?.passed) {
    return (
      <div className="register-page">
        <div className="register-card register-success" role="status">
          <div className="success-icon" aria-hidden="true">✓</div>
          <h2>Training complete!</h2>
          <p>
            {profile.status === "approved"
              ? "You're approved and trained. You can now accept deliveries."
              : "Once an administrator approves your account, you'll be able to accept deliveries."}
          </p>
        </div>
      </div>
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    if (Object.keys(answers).length < QUESTIONS.length) {
      setError("Please answer every question.");
      return;
    }

    const correct = QUESTIONS.filter((q) => answers[q.id] === q.answer).length;
    const score = correct / QUESTIONS.length;
    const passed = score >= PASSING_SCORE;

    if (passed) {
      setSaving(true);
      try {
        await markTrainingCompleted(profile.uid, score);
        onComplete?.();
      } catch {
        setError("Could not save your training result. Please try again.");
        setSaving(false);
        return;
      }
      setSaving(false);
    }
    setResult({ correct, passed });
  }

  return (
    <div className="register-page">
      <div className="register-card">
        <div className="register-header">
          <div className="register-icon" aria-hidden="true">
            <i className="bi bi-mortarboard"></i>
          </div>
          <h1>Volunteer training</h1>
          <p>Read the guidelines below, then answer the quiz. You need 4 out of 5 to pass.</p>
        </div>

        {SECTIONS.map((section) => (
          <section key={section.title} style={{ marginBottom: "18px" }}>
            <h2 style={{ fontSize: "1.1rem", color: "#2d4b37" }}>{section.title}</h2>
            <p style={{ color: "#555", lineHeight: 1.6 }}>{section.text}</p>
          </section>
        ))}

        <form onSubmit={handleSubmit} className="register-form" noValidate>
          {QUESTIONS.map((q, index) => (
            <fieldset key={q.id} style={{ border: "none", padding: 0, margin: 0 }}>
              <legend style={{ fontWeight: 600, color: "#2d4b37", marginBottom: "8px" }}>
                {index + 1}. {q.question}
              </legend>
              {q.options.map((option, optionIndex) => (
                <label key={option} style={{ display: "block", color: "#333", fontWeight: 400, marginBottom: "6px" }}>
                  <input
                    type="radio"
                    name={q.id}
                    checked={answers[q.id] === optionIndex}
                    onChange={() => setAnswers({ ...answers, [q.id]: optionIndex })}
                    style={{ width: "auto", marginRight: "8px" }}
                  />
                  {option}
                </label>
              ))}
            </fieldset>
          ))}

          {result && !result.passed && (
            <p className="register-error" role="alert">
              You got {result.correct} out of {QUESTIONS.length}. Review the guidelines and try again.
            </p>
          )}
          {error && <p className="register-error" role="alert">{error}</p>}

          <button type="submit" className="register-button" disabled={saving}>
            {saving ? "Saving..." : "Submit quiz →"}
          </button>
        </form>
      </div>
    </div>
  );
}