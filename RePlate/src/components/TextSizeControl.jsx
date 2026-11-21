import { useEffect, useState } from "react";
import "../Styles/TextSizeControl.css";

// US12: lets users make the text smaller or larger.
// Works because the app's styles use "rem" sizes, which follow the root font size.
const SIZES = {
  xsmall: { px: "12px", label: "A--", name: "Extra small text" },
  small: { px: "14px", label: "A-", name: "Small text" },
  medium: { px: "16px", label: "A", name: "Normal text" },
  large: { px: "20px", label: "A+", name: "Large text" },
  xlarge: { px: "24px", label: "A++", name: "Extra large text" },
};
const STORAGE_KEY = "replate_text_size";

function loadSavedSize() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return SIZES[saved] ? saved : "medium";
  } catch {
    return "medium";
  }
}

export default function TextSizeControl() {
  const [size, setSize] = useState(loadSavedSize);

  useEffect(() => {
    document.documentElement.style.fontSize = SIZES[size].px;
    try {
      localStorage.setItem(STORAGE_KEY, size);
    } catch {
      // Saving is optional; the size still applies for this visit.
    }
  }, [size]);

  return (
    <div role="group" aria-label="Text size" className="text-size-control">
      <span>Text size:</span>
      {Object.entries(SIZES).map(([key, option]) => (
        <button
          key={key}
          type="button"
          onClick={() => setSize(key)}
          aria-pressed={size === key}
          aria-label={option.name}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
