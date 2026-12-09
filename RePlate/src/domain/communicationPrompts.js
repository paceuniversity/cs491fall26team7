export const COMMUNICATION_PROMPTS = Object.freeze([
    { id: "at-the-door", label: "I'm at the door" },
    { id: "please-call", label: "Please call me" },
    { id: "leave-at-door", label: "Please leave it at the door" },
    { id: "need-a-minute", label: "I need a few more minutes" },
    { id: "cannot-come-to-door", label: "I cannot come to the door" },
  ]);
  
  const PROMPTS_BY_ID = new Map(
    COMMUNICATION_PROMPTS.map((prompt) => [prompt.id, prompt]),
  );
  
  const MESSAGE_FIELDS = [
    "deliveryId",
    "recipientId",
    "volunteerId",
    "promptId",
    "message",
    "sentAt",
  ];
  
  export function getCommunicationPrompt(promptId) {
    return PROMPTS_BY_ID.get(promptId) ?? null;
  }
  
  export function canReceivePrompts(delivery) {
    return (
      Boolean(delivery?.volunteerId) &&
      (delivery.status === "accepted" || delivery.status === "picked-up")
    );
  }
  
  export function buildPromptRecord({ delivery, recipientId, prompt, sentAt }) {
    if (!delivery?.id || !recipientId) {
      throw new Error("A delivery and recipient are required.");
    }
    if (delivery.recipientId && delivery.recipientId !== recipientId) {
      throw new Error("You can only message your own delivery.");
    }
    if (!canReceivePrompts(delivery)) {
      throw new Error(
        "You can send a message after a volunteer accepts your delivery.",
      );
    }
    if (!prompt) throw new Error("Choose one of the provided messages.");
  
    return {
      deliveryId: delivery.id,
      recipientId,
      volunteerId: delivery.volunteerId,
      promptId: prompt.id,
      message: prompt.label,
      sentAt,
    };
  }
  
  export function promptRecordKeys() {
    return [...MESSAGE_FIELDS];
  }