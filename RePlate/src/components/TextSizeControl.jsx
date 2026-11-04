import { useEffect, useState } from "react";
import "./TextSizeControl.css";
// US12: lets users make the text smaller or larger.
// Works because the app's styles use "rem" sizes, which follow the root font size.
const SIZES = { small: "14px", medium: "16px", large: "20px" };
const LABELS = { small: "A-", medium: "A", large: "A+" };
const STORAGE_KEY = "replate_text_size";

function loadSavedSize() {
  try {
    return localStorage.getItem(STORAGE_KEY) || "medium";
  } catch {
    return "medium";
  }
}

export default function TextSizeControl() {
  const [size, setSize] = useState(loadSavedSize);

  useEffect(() => {
    document.documentElement.style.fontSize = SIZES[size] || SIZES.medium;
    try {
      localStorage.setItem(STORAGE_KEY, size);
    } catch {
      // Saving is optional; the size still applies for this visit.
    }
  }, [size]);

  return (
    <div role="group" aria-label="Text size" className="text-size-control">
      <span>Text size:</span>
      {Object.keys(SIZES).map((key) => (
        <button
          key={key}
          type="button"
          onClick={() => setSize(key)}
          aria-pressed={size === key}
          aria-label={`${key} text`}
        >
          {LABELS[key]}
        </button>
      ))}
    </div>
  );
}