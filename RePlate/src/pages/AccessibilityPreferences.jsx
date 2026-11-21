import { useEffect, useState } from "react";
import { DEFAULT_ACCESSIBILITY_PREFERENCES } from "../domain/accessibilityPreferences";
import {
  getAccessibilityPreferences,
  saveAccessibilityPreferences,
} from "../services/accessibilityService";
import "../Styles/AccessibilityPreferences.css";

const ACCESSIBILITY_OPTIONS = [
  {
    name: "screenReader",
    label: "I use a screen reader",
  },
  {
    name: "largeControls",
    label: "I need large controls and clear focus indicators",
  },
  {
    name: "reducedMotion",
    label: "I prefer reduced motion",
  },
  {
    name: "stepFreeAccess",
    label: "My delivery location requires step-free access",
  },
];

const DELIVERY_OPTIONS = [
  {
    name: "contactlessDropoff",
    label: "Leave the delivery at my door",
  },
  {
    name: "callOnArrival",
    label: "Call me when the volunteer arrives",
  },
  {
    name: "textOnlyCommunication",
    label: "Use text messages instead of calls",
  },
  {
    name: "inHomeAssistance",
    label: "I may need in-home delivery assistance",
  },
];

export default function AccessibilityPreferences({ userId, role }) {
  const [preferences, setPreferences] = useState({
    ...DEFAULT_ACCESSIBILITY_PREFERENCES,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadPreferences() {
      if (!userId || role !== "recipient") {
        if (active) {
          setError(
            "Sign in with a recipient account to manage accessibility preferences.",
          );
          setLoading(false);
        }
        return;
      }

      try {
        const storedPreferences = await getAccessibilityPreferences(userId);
        if (active) setPreferences(storedPreferences);
      } catch {
        if (active) {
          setError(
            "Your preferences could not be loaded. Check your connection and try again.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadPreferences();
    return () => {
      active = false;
    };
  }, [role, userId]);

  function handleCheckbox(event) {
    setPreferences({
      ...preferences,
      [event.target.name]: event.target.checked,
    });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setMessage("");
    setError("");
    setSaving(true);

    try {
      const savedPreferences = await saveAccessibilityPreferences(
        userId,
        preferences,
      );
      setPreferences(savedPreferences);
      setMessage("Your accessibility and delivery preferences were saved.");
    } catch {
      setError(
        "Your preferences could not be saved. Check your connection and try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  function renderOptions(options) {
    return options.map((option) => (
      <label className="preference-option" key={option.name}>
        <input
          name={option.name}
          type="checkbox"
          checked={preferences[option.name]}
          onChange={handleCheckbox}
        />
        <span>{option.label}</span>
      </label>
    ));
  }

  if (loading) {
    return <p role="status">Loading your preferences...</p>;
  }

  return (
    <section className="preferences-page" aria-labelledby="preferences-title">
      <h2 id="preferences-title">Accessibility and delivery preferences</h2>
      <p>
        These preferences are optional. They are stored on your protected
        recipient profile so RePlate can accommodate your needs.
      </p>

      <form onSubmit={handleSubmit}>
        <fieldset>
          <legend>Accessibility needs</legend>
          <div className="preferences-grid">
            {renderOptions(ACCESSIBILITY_OPTIONS)}
          </div>
        </fieldset>

        <fieldset>
          <legend>Delivery assistance</legend>
          <div className="preferences-grid">
            {renderOptions(DELIVERY_OPTIONS)}
          </div>
        </fieldset>

        <div className="preferences-field">
          <label htmlFor="additionalNotes">
            Additional instructions (optional)
          </label>
          <textarea
            id="additionalNotes"
            name="additionalNotes"
            value={preferences.additionalNotes}
            maxLength={500}
            rows={4}
            onChange={(event) =>
              setPreferences({
                ...preferences,
                additionalNotes: event.target.value,
              })
            }
          />
          <small>
            {preferences.additionalNotes.length}/500 characters. Do not include
            medical documents or other unnecessary private information.
          </small>
        </div>

        <p className="preferences-privacy-note">
          Selecting in-home assistance records a preference only. It does not
          authorize a volunteer to enter your home.
        </p>

        <button type="submit" disabled={saving || !userId}>
          {saving ? "Saving..." : "Save preferences"}
        </button>
      </form>

      {message && (
        <p className="preferences-status preferences-success" role="status">
          {message}
        </p>
      )}
      {error && (
        <p className="preferences-status preferences-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
