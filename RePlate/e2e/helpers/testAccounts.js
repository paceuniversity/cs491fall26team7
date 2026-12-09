import { expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

const PROJECT_ID = "demo-replate";

const AUTH_URL = "http://127.0.0.1:9099";

const FIRESTORE_URL = `http://127.0.0.1:8080/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

export async function createTestAccount(request, role) {
  const email = `${role}-${randomUUID()}@example.test`;
  const password = "RePlateTest2026!";

  // Create an account in the local Authentication emulator.
  const authResponse = await request.post(
    `${AUTH_URL}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`,
    {
      data: {
        email,
        password,
        returnSecureToken: true,
      },
    },
  );

  expect(authResponse.ok()).toBeTruthy();

  const account = await authResponse.json();
  const uid = account.localId;

  const profile = {
    name: `${role} test user`,
    email,
    role,
    phone: "2125550100",
  };

  if (role === "recipient") {
    Object.assign(profile, {
      dateOfBirth: "1995-01-01",
      verificationCode: `RPL-${uid.slice(0, 8).toUpperCase()}`,
      eligibilityStatus: "approved",
    });
  }

  if (role === "business") {
    Object.assign(profile, {
      businessName: "Test Community Cafe",
      businessType: "restaurant",
      address: "100 Test Street, New York, NY",
    });
  }

  if (role === "volunteer") {
    Object.assign(profile, {
      area: "Brooklyn",
      status: "approved",
      trainingCompleted: true,
    });
  }

  // Convert profile values to Firestore REST format.
  const fields = Object.fromEntries(
    Object.entries(profile).map(([key, value]) => [
      key,
      typeof value === "boolean"
        ? { booleanValue: value }
        : { stringValue: value },
    ]),
  );

  fields.createdAt = {
    timestampValue: new Date().toISOString(),
  };

  // Seed the local emulator using its administrative test access.
  const profileResponse = await request.patch(`${FIRESTORE_URL}/users/${uid}`, {
    headers: {
      Authorization: "Bearer owner",
    },
    data: { fields },
  });

  expect(profileResponse.ok()).toBeTruthy();

  return { uid, email, password, role };
}

export async function loginAs(page, account) {
  await page.goto("/");

  await page
    .locator(".home-nav-actions")
    .getByRole("button", {
      name: "Log in",
      exact: true,
    })
    .click();

  await page.locator("#login-email").fill(account.email);
  await page.locator("#login-password").fill(account.password);

  await page.locator(".login-button").click();
}
