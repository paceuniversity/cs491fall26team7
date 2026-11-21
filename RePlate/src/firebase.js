import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: "AIzaSyBijExQLGnnR9p6o6z3KLaoWTlDzWz1sBM",
  authDomain: "cs491fall26team7.firebaseapp.com",
  projectId: "cs491fall26team7",
  storageBucket: "cs491fall26team7.firebasestorage.app",
  messagingSenderId: "551157039578",
  appId: "1:551157039578:web:a129c548a970cfa2b7c0e3",
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

export default app;
