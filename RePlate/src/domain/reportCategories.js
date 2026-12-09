// Report categories per role. The id is what the report document stores in its
// `category` field (it did before this list moved out of the page), and the
// recipient list is exactly the one the form shipped with.

const RECIPIENT = [
  {
    id: "theft",
    label: "Theft or Missing Food",
    description: "Food or items taken, or expected food missing from a pickup.",
  },
  {
    id: "misuse",
    label: "Misuse or Misconduct",
    description: "Someone misusing the platform or behaving inappropriately.",
  },
  {
    id: "food_safety",
    label: "Food Safety Concern",
    description: "Food that looked, smelled or was stored unsafely.",
  },
  {
    id: "delivery",
    label: "Delivery Concern",
    description: "A delivery or drop-off that went wrong.",
  },
  {
    id: "inaccurate_listing",
    label: "Inaccurate Listing",
    description: "A listing that did not match what was actually available.",
  },
  {
    id: "other",
    label: "Other",
    description: "Anything else you need to report.",
  },
];

const BUSINESS = [
  {
    id: "volunteer_conduct",
    label: "Volunteer Conduct or No-Show",
    description: "A volunteer who behaved poorly, arrived late or did not come.",
  },
  {
    id: "recipient_conduct",
    label: "Recipient Conduct or No-Show",
    description: "A recipient who behaved poorly, arrived late or did not collect.",
  },
  {
    id: "order_sync",
    label: "Orders or Requests Not Updating",
    description: "Orders or requests that are stuck, missing or out of date.",
  },
  {
    id: "pickup_schedule",
    label: "Pickup Schedule or Window Problem",
    description: "A pickup window or schedule that does not work for the business.",
  },
  {
    id: "account_profile",
    label: "Account, Profile or Verification Issue",
    description: "A problem with the account, business profile or verification.",
  },
  {
    id: "app_problem",
    label: "App Problem (map, upload, sign-in)",
    description: "The app misbehaving: the map, a photo upload or signing in.",
  },
  {
    id: "other",
    label: "Something Else",
    description: "Anything else you need to report.",
  },
];

const VOLUNTEER = [
  {
    id: "pickup_details",
    label: "Pickup Address or Hours Wrong",
    description: "The address or opening hours sent you to the wrong place.",
  },
  {
    id: "order_not_ready",
    label: "Order Not Ready at Pickup",
    description: "The food was not ready, missing or not as described.",
  },
  {
    id: "recipient_unreachable",
    label: "Recipient Unreachable",
    description: "You could not reach the recipient to complete the drop-off.",
  },
  {
    id: "unsafe_location",
    label: "Unsafe or Inaccessible Delivery Location",
    description: "The pickup or drop-off location was unsafe or impossible to reach.",
  },
  {
    id: "app_navigation",
    label: "App or Map/Navigation Problem",
    description: "The app, route, map or navigation did not work as expected.",
  },
  {
    id: "account_training",
    label: "Account or Training Issue",
    description: "A problem with your volunteer account, approval or training.",
  },
  {
    id: "other",
    label: "Something Else",
    description: "Anything else you need to report.",
  },
];

// Every list is frozen so a page cannot mutate the shared options.
function freeze(list) {
  return Object.freeze(list.map((option) => Object.freeze(option)));
}

const LISTS = Object.freeze({
  recipient: freeze(RECIPIENT),
  business: freeze(BUSINESS),
  volunteer: freeze(VOLUNTEER),
});

// Admin (and anything unknown) sees the recipient list: it is the broadest one
// and it keeps the form useful rather than empty.
export function reportCategoriesFor(role) {
  return LISTS[role] ?? LISTS.recipient;
}
