const SENSITIVE_KEYS = new Set([
    "verificationCode",
    "dateOfBirth",
    "password",
    "email",
    "phone",
    "phoneNumber",
    "address",
    "apartment",
    "location",
    "eligibility",
  ]);
  
  const VOLUNTEER_DELIVERY_FIELDS = [
    "id",
    "foodSummary",
    "quantity",
    "pickupArea",
    "deliveryArea",
    "pickupAddress",
    "deliveryAddress",
    "pickupWindowStart",
    "status",
    "volunteerId",
    "recipientId",
    "businessId",
  ];
  
  export function redactSensitive(value) {
    if (Array.isArray(value)) return value.map(redactSensitive);
    if (!value || typeof value !== "object") return value;
  
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        SENSITIVE_KEYS.has(key) ? "[redacted]" : redactSensitive(entry),
      ]),
    );
  }
  
  export function toVolunteerDeliveryView(delivery) {
    return Object.fromEntries(
      VOLUNTEER_DELIVERY_FIELDS.filter((field) => delivery?.[field] !== undefined).map(
        (field) => [field, delivery[field]],
      ),
    );
  }