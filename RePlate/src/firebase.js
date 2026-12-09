import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator } from "firebase/firestore";
import { getStorage, connectStorageEmulator } from "firebase/storage";

// Existing Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyBijExQLGnnR9p6o6z3KLaoWTlDzWz1sBM",
  authDomain: "cs491fall26team7.firebaseapp.com",
  projectId: "cs491fall26team7",
  storageBucket: "cs491fall26team7.firebasestorage.app",
  messagingSenderId: "551157039578",
  appId: "1:551157039578:web:a129c548a970cfa2b7c0e3",
};

// US47: Enable emulators only during local testing
const useEmulators =
  import.meta.env.DEV && import.meta.env.VITE_USE_FIREBASE_EMULATORS === "true";

// Isolated testing configuration
const emulatorConfig = {
  apiKey: "demo-api-key",
  authDomain: "demo-replate.firebaseapp.com",
  projectId: "demo-replate",
  storageBucket: "demo-replate.appspot.com",
  appId: "demo-replate-app",
};

// Initialize Firebase
const app = initializeApp(useEmulators ? emulatorConfig : firebaseConfig);

// Initialize Firebase services
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

// Connect to local emulators during testing
if (useEmulators) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", {
    disableWarnings: true,
  });

  connectFirestoreEmulator(db, "127.0.0.1", 8080);

  connectStorageEmulator(storage, "127.0.0.1", 9199);
}

export default app;
