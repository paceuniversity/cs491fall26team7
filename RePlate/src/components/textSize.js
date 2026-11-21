// US12: shared text size settings, used by TextSizeControl and App.jsx.
export const SIZES = {
    xsmall: { px: "12px", label: "A--", name: "Extra small text" },
    small: { px: "14px", label: "A-", name: "Small text" },
    medium: { px: "16px", label: "A", name: "Normal text" },
    large: { px: "20px", label: "A+", name: "Large text" },
    xlarge: { px: "24px", label: "A++", name: "Extra large text" },
  };
  
  const STORAGE_KEY = "replate_text_size";
  
  export function loadSavedSize() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return SIZES[saved] ? saved : "medium";
    } catch {
      return "medium";
    }
  }
  
  // Changes the text size for the whole app and remembers it.
  export function applyTextSize(size) {
    const option = SIZES[size] || SIZES.medium;
    document.documentElement.style.fontSize = option.px;
    try {
      localStorage.setItem(STORAGE_KEY, size);
    } catch {
      // Saving is optional; the size still applies for this visit.
    }
  }