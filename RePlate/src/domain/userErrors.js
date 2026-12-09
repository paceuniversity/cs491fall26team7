const FIREBASE_MESSAGES = {
    "permission-denied": "You do not have permission to do that.",
    unavailable: "The service is unavailable. Check your connection and try again.",
    "deadline-exceeded": "The request took too long. Please try again.",
    "auth/network-request-failed":
      "Network error. Check your connection and try again.",
    "not-found": "That record could not be found. Refresh and try again.",
    aborted: "That request was interrupted. Please try again.",
    "resource-exhausted": "Too many requests. Wait a moment and try again.",
  };
  
  const SENSITIVE_PATTERN =
    /verification|password|dateofbirth|address|apartment|@/i;
  
  export function friendlyError(error, fallback) {
    const code = typeof error?.code === "string" ? error.code : "";
    if (code) return FIREBASE_MESSAGES[code] ?? fallback;
  
    const message = typeof error?.message === "string" ? error.message.trim() : "";
    if (message && !SENSITIVE_PATTERN.test(message)) return message;
    return fallback;
  }