import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../firebase";
import {
  DEFAULT_ACCESSIBILITY_PREFERENCES,
  normalizeAccessibilityPreferences,
} from "../domain/accessibilityPreferences";

export async function getAccessibilityPreferences(userId) {
  if (!userId) {
    throw new Error("You must be signed in to view accessibility preferences.");
  }

  const snapshot = await getDoc(doc(db, "users", userId));
  const storedPreferences = snapshot.exists()
    ? snapshot.data().accessibilityPreferences
    : null;

  return storedPreferences
    ? normalizeAccessibilityPreferences(storedPreferences)
    : { ...DEFAULT_ACCESSIBILITY_PREFERENCES };
}

export async function saveAccessibilityPreferences(userId, preferences) {
  if (!userId) {
    throw new Error("You must be signed in to save accessibility preferences.");
  }

  const normalized = normalizeAccessibilityPreferences(preferences);
  await setDoc(
    doc(db, "users", userId),
    {
      accessibilityPreferences: {
        ...normalized,
        updatedAt: serverTimestamp(),
      },
    },
    { merge: true },
  );

  return normalized;
}