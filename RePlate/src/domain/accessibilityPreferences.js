export const DEFAULT_ACCESSIBILITY_PREFERENCES = Object.freeze({
  screenReader: false,
  largeControls: false,
  reducedMotion: false,
  stepFreeAccess: false,
  contactlessDropoff: false,
  callOnArrival: false,
  textOnlyCommunication: false,
  inHomeAssistance: false,
  additionalNotes: "",
});

const BOOLEAN_FIELDS = Object.keys(DEFAULT_ACCESSIBILITY_PREFERENCES).filter(
  (field) => field !== "additionalNotes",
);

export function normalizeAccessibilityPreferences(preferences) {
  const normalized = {
    ...DEFAULT_ACCESSIBILITY_PREFERENCES,
    additionalNotes: String(preferences.additionalNotes ?? "")
      .trim()
      .slice(0, 500),
  };

  for (const field of BOOLEAN_FIELDS) {
    normalized[field] = Boolean(preferences[field]);
  }

  return normalized;
}