import {
    addDoc,
    collection,
    doc,
    getDoc,
    getDocs,
    query,
    serverTimestamp,
    where,
  } from "firebase/firestore";
  import {
    buildPromptRecord,
    canReceivePrompts,
    getCommunicationPrompt,
  } from "../domain/communicationPrompts";
  import { db } from "../firebase";
  
  const DELIVERY_REQUESTS = "deliveryRequests";
  const DELIVERY_MESSAGES = "deliveryMessages";
  
  export async function getRecipientActiveDeliveries(recipientId) {
    if (!recipientId) return [];
  
    const snapshot = await getDocs(
      query(
        collection(db, DELIVERY_REQUESTS),
        where("recipientId", "==", recipientId),
      ),
    );
  
    return snapshot.docs
      .map((deliveryDocument) => ({
        id: deliveryDocument.id,
        ...deliveryDocument.data(),
      }))
      .filter(canReceivePrompts);
  }
  
  export async function sendCommunicationPrompt(deliveryId, recipientId, promptId) {
    const prompt = getCommunicationPrompt(promptId);
    const deliverySnapshot = await getDoc(doc(db, DELIVERY_REQUESTS, deliveryId));
    if (!deliverySnapshot.exists()) {
      throw new Error("This delivery could not be found. Refresh and try again.");
    }
  
    const record = buildPromptRecord({
      delivery: { id: deliverySnapshot.id, ...deliverySnapshot.data() },
      recipientId,
      prompt,
      sentAt: new Date().toISOString(),
    });
  
    await addDoc(collection(db, DELIVERY_MESSAGES), {
      ...record,
      createdAt: serverTimestamp(),
    });
  
    return record;
  }
  
  export async function getLatestPromptsByDelivery(deliveryIds) {
    const prompts = {};
  
    await Promise.all(
      deliveryIds.filter(Boolean).map(async (deliveryId) => {
        const snapshot = await getDocs(
          query(
            collection(db, DELIVERY_MESSAGES),
            where("deliveryId", "==", deliveryId),
          ),
        );
        const latest = snapshot.docs
          .map((messageDocument) => messageDocument.data())
          .sort((first, second) =>
            String(second.sentAt ?? "").localeCompare(String(first.sentAt ?? "")),
          )[0];
        if (latest?.message) prompts[deliveryId] = latest.message;
      }),
    );
  
    return prompts;
  }