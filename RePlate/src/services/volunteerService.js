import {
    collection, query, where, getDocs, doc, updateDoc, serverTimestamp,
  } from "firebase/firestore";
  import { db, auth } from "../firebase";
  
  // US24: admins review volunteers who signed up with status "pending" (from US18).
  
  export async function getPendingVolunteers() {
    const q = query(
      collection(db, "users"),
      where("role", "==", "volunteer"),
      where("status", "==", "pending"),
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => ({ uid: d.id, ...d.data() }));
  }
  
  export async function setVolunteerStatus(uid, status) {
    if (!["approved", "rejected"].includes(status)) {
      throw new Error("Status must be 'approved' or 'rejected'.");
    }
    await updateDoc(doc(db, "users", uid), {
      status,
      reviewedAt: serverTimestamp(),
      reviewedBy: auth.currentUser?.uid ?? null, // who approved it (US50 auditability)
    });
  }