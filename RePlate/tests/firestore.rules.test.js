// @vitest-environment node

import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from "@firebase/rules-unit-testing";

import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp,
} from "firebase/firestore";

import { beforeAll, beforeEach, afterAll, describe, it } from "vitest";

import { readFileSync } from "node:fs";

let testEnv;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: "demo-replate",
    firestore: {
      host: "127.0.0.1",
      port: 8080,
      rules: readFileSync("firestore.rules", "utf8"),
    },
  });
}, 30000);

beforeEach(async () => {
  await testEnv.clearFirestore();

  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();

    const users = {
      recipient1: {
        role: "recipient",
        eligibility: { status: "verified" },
      },
      recipient2: {
        role: "recipient",
        eligibility: { status: "pending-review" },
      },
      business1: {
        role: "business",
      },
      business2: {
        role: "business",
      },
      volunteer1: {
        role: "volunteer",
        status: "approved",
      },
      volunteer2: {
        role: "volunteer",
        status: "pending",
      },
      volunteer3: {
        role: "volunteer",
        status: "approved",
      },
      admin1: {
        role: "admin",
      },
    };

    for (const [uid, profile] of Object.entries(users)) {
      await setDoc(doc(db, "users", uid), profile);
    }

    await setDoc(doc(db, "foodListings", "listing1"), {
      businessId: "business1",
      foodName: "Sandwiches",
      quantity: 10,
      status: "available",
    });

    await setDoc(doc(db, "foodRequests", "request1"), {
      recipientId: "recipient1",
      businessId: "business1",
      listingId: "listing1",
      quantity: 2,
      method: "delivery",
      status: "volunteer_assigned",
      volunteerId: "volunteer1",
      deliveryRequestId: "delivery1",
    });

    await setDoc(doc(db, "deliveryRequests", "delivery1"), {
      requestId: "request1",
      recipientId: "recipient1",
      volunteerId: "volunteer1",
      status: "accepted",
    });

    await setDoc(doc(db, "deliveryRequests", "delivery2"), {
      requestId: "request2",
      recipientId: "recipient2",
      volunteerId: null,
      status: "available",
    });

    await setDoc(doc(db, "reports", "report1"), {
      reporterId: "recipient1",
      reporterRole: "recipient",
      category: "food_safety",
      description: "Test incident report",
      referenceId: "",
      status: "pending",
    });
  });
}, 30000);

afterAll(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

function userDb(uid) {
  return testEnv.authenticatedContext(uid).firestore();
}

describe("US46: Role-Based Access Control", () => {
  // Authentication

  it("denies unauthenticated access to private profiles", async () => {
    const db = testEnv.unauthenticatedContext().firestore();

    await assertFails(getDoc(doc(db, "users", "recipient1")));
  });

  // User profiles

  it("allows users to read their own profile", async () => {
    const db = userDb("recipient1");

    await assertSucceeds(getDoc(doc(db, "users", "recipient1")));
  });

  it("denies access to another user's profile", async () => {
    const db = userDb("recipient1");

    await assertFails(getDoc(doc(db, "users", "recipient2")));
  });

  it("allows administrators to read user profiles", async () => {
    const db = userDb("admin1");

    await assertSucceeds(getDoc(doc(db, "users", "recipient1")));
  });

  it("prevents users from promoting themselves to admin", async () => {
    const db = userDb("recipient1");

    await assertFails(
      updateDoc(doc(db, "users", "recipient1"), {
        role: "admin",
      }),
    );
  });

  it("prevents users from changing their UID", async () => {
    const db = userDb("recipient1");

    await assertFails(
      updateDoc(doc(db, "users", "recipient1"), {
        uid: "admin1",
      }),
    );
  });

  it("prevents registration as an administrator", async () => {
    const db = userDb("newUser");

    await assertFails(
      setDoc(doc(db, "users", "newUser"), {
        role: "admin",
      }),
    );
  });

  // Eligibility

  it("prevents recipients from verifying themselves", async () => {
    const db = userDb("recipient2");

    await assertFails(
      updateDoc(doc(db, "users", "recipient2"), {
        eligibility: {
          status: "verified",
        },
      }),
    );
  });

  it("prevents businesses from submitting recipient eligibility", async () => {
    const db = userDb("business1");

    await assertFails(
      updateDoc(doc(db, "users", "business1"), {
        eligibility: {
          status: "pending-review",
          eligibilityTypes: ["low-income"],
          checkedAt: serverTimestamp(),
        },
      }),
    );
  });

  it("allows recipients to submit eligibility for review", async () => {
    const db = userDb("recipient2");

    await assertSucceeds(
      updateDoc(doc(db, "users", "recipient2"), {
        eligibility: {
          status: "pending-review",
          eligibilityTypes: ["low-income"],
          checkedAt: serverTimestamp(),
        },
      }),
    );
  });

  it("allows administrators to verify recipients", async () => {
    const db = userDb("admin1");

    await assertSucceeds(
      updateDoc(doc(db, "users", "recipient2"), {
        eligibility: {
          status: "verified",
        },
      }),
    );
  });

  // Business permissions

  it("prevents recipients from creating food listings", async () => {
    const db = userDb("recipient1");

    await assertFails(
      setDoc(doc(db, "foodListings", "unauthorizedListing"), {
        businessId: "recipient1",
        foodName: "Bread",
        quantity: 5,
        status: "available",
      }),
    );
  });

  it("allows businesses to update their own listings", async () => {
    const db = userDb("business1");

    await assertSucceeds(
      updateDoc(doc(db, "foodListings", "listing1"), {
        quantity: 8,
      }),
    );
  });

  it("prevents businesses from updating another business's listings", async () => {
    const db = userDb("business2");

    await assertFails(
      updateDoc(doc(db, "foodListings", "listing1"), {
        quantity: 0,
      }),
    );
  });

  // Food request permissions

  it("allows recipients to read their own food requests", async () => {
    const db = userDb("recipient1");

    await assertSucceeds(getDoc(doc(db, "foodRequests", "request1")));
  });

  it("prevents recipients from reading another recipient's requests", async () => {
    const db = userDb("recipient2");

    await assertFails(getDoc(doc(db, "foodRequests", "request1")));
  });

  it("allows businesses to read requests for their listings", async () => {
    const db = userDb("business1");

    await assertSucceeds(getDoc(doc(db, "foodRequests", "request1")));
  });

  // Volunteer permissions

  it("prevents volunteers from approving themselves", async () => {
    const db = userDb("volunteer2");

    await assertFails(
      updateDoc(doc(db, "users", "volunteer2"), {
        status: "approved",
      }),
    );
  });

  it("prevents unapproved volunteers from reading available deliveries", async () => {
    const db = userDb("volunteer2");

    await assertFails(getDoc(doc(db, "deliveryRequests", "delivery2")));
  });

  it("allows approved volunteers to read available deliveries", async () => {
    const db = userDb("volunteer1");

    await assertSucceeds(getDoc(doc(db, "deliveryRequests", "delivery2")));
  });

  it("allows volunteers to read their assigned deliveries", async () => {
    const db = userDb("volunteer1");

    await assertSucceeds(getDoc(doc(db, "deliveryRequests", "delivery1")));
  });

  it("prevents volunteers from reading another volunteer's assigned deliveries", async () => {
    const db = userDb("volunteer3");

    await assertFails(getDoc(doc(db, "deliveryRequests", "delivery1")));
  });

  it("prevents volunteers from updating another volunteer's deliveries", async () => {
    const db = userDb("volunteer3");

    await assertFails(
      updateDoc(doc(db, "deliveryRequests", "delivery1"), {
        status: "picked-up",
        pickedUpAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  });

  // Administrator permissions

  it("prevents recipients from reading incident reports", async () => {
    const db = userDb("recipient1");

    await assertFails(getDoc(doc(db, "reports", "report1")));
  });

  it("allows administrators to read incident reports", async () => {
    const db = userDb("admin1");

    await assertSucceeds(getDoc(doc(db, "reports", "report1")));
  });
});
