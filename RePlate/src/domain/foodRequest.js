const REQUEST_METHODS = new Set(["pickup", "delivery"]);

export function normalizeRequestMethod(method = "pickup") {
  if (!REQUEST_METHODS.has(method)) {
    throw new Error("Choose pickup or delivery.");
  }
  return method;
}

export function planFoodClaim(listing, recipientId) {
  if (!recipientId) throw new Error("Sign in before requesting food.");
  if (!listing || listing.status !== "available") {
    throw new Error("This food is no longer available.");
  }

  const quantity = Number(listing.quantity);
  if (!Number.isFinite(quantity) || quantity < 1) {
    throw new Error("This food is no longer available.");
  }

  const activeRecipientIds = Array.isArray(listing.activeRecipientIds)
    ? listing.activeRecipientIds
    : [];
  if (activeRecipientIds.includes(recipientId)) {
    throw new Error("You already requested this food.");
  }

  const remaining = quantity - 1;
  return {
    quantity: remaining,
    status: remaining === 0 ? "claimed" : "available",
    activeRecipientIds: [...activeRecipientIds, recipientId],
  };
}