// US46: Role-Based Access Control

export const ROLES = Object.freeze({
  RECIPIENT: "recipient",
  BUSINESS: "business",
  VOLUNTEER: "volunteer",
  ADMIN: "admin",
});

// Every role, in one frozen list. Exported so the bottom nav can describe
// "any signed-in role" without hand-writing role strings.
export const ALL_ROLES = Object.freeze(Object.values(ROLES));

const PUBLIC_PAGES = [
  "home",
  "login",
  "register",
  "business",
  "volunteer",
  "forgot-password",
];

const PAGE_PERMISSIONS = Object.freeze({
  "business-dashboard": [ROLES.BUSINESS],

  "business-listings": [ROLES.BUSINESS],

  browse: [ROLES.RECIPIENT],
  
  "delivery-messages": [ROLES.RECIPIENT],

  "my-requests": [ROLES.RECIPIENT],

  eligibility: [ROLES.RECIPIENT],

  "account-settings": ALL_ROLES,

  // Recipient-only: the page manages pickup accessibility and delivery
  // preferences, which businesses and volunteers never need.
  preferences: [ROLES.RECIPIENT],

  "volunteer-training": [ROLES.VOLUNTEER],

  "volunteer-deliveries": [ROLES.VOLUNTEER],

  // Volunteers only: the driving view for one accepted delivery.
  "volunteer-navigation": [ROLES.VOLUNTEER],

  admin: [ROLES.ADMIN],

  "report-issue": [ROLES.RECIPIENT, ROLES.BUSINESS, ROLES.VOLUNTEER],
});

export function canAccessPage(profile, page) {
  if (PUBLIC_PAGES.includes(page)) {
    return true;
  }

  if (!profile?.role) {
    return false;
  }

  const allowedRoles = PAGE_PERMISSIONS[page] ?? [];

  return allowedRoles.includes(profile.role);
}
