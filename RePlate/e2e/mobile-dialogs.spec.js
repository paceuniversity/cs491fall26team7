import { test, expect } from "@playwright/test";
import { createTestAccount, loginAs } from "./helpers/testAccounts.js";

const VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
];

const ACCOUNTS = [
  {
    role: "business",
    navigation: "Food Listings",
    opener: ".business-identity-button",
    settings: "Business Settings",
  },
  {
    role: "recipient",
    navigation: "Browse Food",
    opener: ".recipient-account-button",
    settings: "Settings",
  },
];

async function expectDialogFits(page, dialog) {
  await expect(dialog).toBeVisible();

  await page.evaluate(() => document.fonts.ready);

  const bounds = await dialog.evaluate((element) => {
    const rect = element.getBoundingClientRect();

    return {
      left: rect.left,
      right: rect.right,
      top: rect.top,
      bottom: rect.bottom,
      viewportWidth: document.documentElement.clientWidth,
      viewportHeight: window.innerHeight,
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    };
  });

  expect(bounds.left).toBeGreaterThanOrEqual(-1);

  expect(bounds.right).toBeLessThanOrEqual(bounds.viewportWidth + 1);

  expect(bounds.top).toBeGreaterThanOrEqual(-1);

  expect(bounds.bottom).toBeLessThanOrEqual(bounds.viewportHeight + 1);

  expect(bounds.scrollWidth).toBeLessThanOrEqual(bounds.clientWidth + 1);

  await expect(
    dialog.getByRole("button", {
      name: "Close",
      exact: true,
    }),
  ).toBeVisible();
}

async function expectControlReachable(page, control) {
  await expect(control).toBeVisible();

  await control.scrollIntoViewIfNeeded();

  await expect(control).toBeInViewport({
    ratio: 0.9,
  });

  const bounds = await control.boundingBox();

  expect(bounds).not.toBeNull();
  expect(bounds.x).toBeGreaterThanOrEqual(-1);

  expect(bounds.x + bounds.width).toBeLessThanOrEqual(
    page.viewportSize().width + 1,
  );
}

for (const viewport of VIEWPORTS) {
  test.describe(`Mobile dialogs at ${viewport.width}px`, () => {
    test.use({ viewport });

    for (const accountType of ACCOUNTS) {
      test(`${accountType.role} account dialogs are responsive`, async ({
        page,
        request,
      }) => {
        const account = await createTestAccount(request, accountType.role);

        await loginAs(page, account);

        const navigation = page.getByRole("navigation", {
          name: "Main navigation",
          exact: true,
        });

        await navigation
          .getByRole("button", {
            name: accountType.navigation,
            exact: true,
          })
          .click();

        const opener = page.locator(accountType.opener);

        await expect(opener).toBeVisible();
        await opener.click();

        const dialog = page.getByRole("dialog");

        // 1. Account menu
        await expectDialogFits(page, dialog);

        await expect(opener).toHaveAttribute("aria-expanded", "true");

        // 2. Account settings
        await dialog
          .getByRole("button", {
            name: new RegExp(accountType.settings),
          })
          .click();

        await expectDialogFits(page, dialog);

        const fields = dialog.locator("input, select");

        expect(await fields.count()).toBeGreaterThan(0);

        for (const field of await fields.all()) {
          await expectControlReachable(page, field);
        }

        // 3. Change password
        await dialog
          .getByRole("button", {
            name: /Change Password/i,
          })
          .click();

        await expectDialogFits(page, dialog);

        for (const id of [
          "#accountPasswordCurrent",
          "#accountPasswordNew",
          "#accountPasswordConfirm",
        ]) {
          await expectControlReachable(page, dialog.locator(id));
        }

        await expectControlReachable(
          page,
          dialog.getByRole("button", {
            name: "Update password",
            exact: true,
          }),
        );

        // Return to settings without changing the password.
        await dialog
          .getByRole("button", {
            name: "Back to settings",
            exact: true,
          })
          .click();

        await dialog
          .getByRole("button", {
            name: "Back",
            exact: true,
          })
          .click();

        // 4. Logout confirmation
        await dialog
          .getByRole("button", {
            name: "Log Out",
            exact: true,
          })
          .click();

        await expectDialogFits(page, dialog);

        await expectControlReachable(
          page,
          dialog.getByRole("button", {
            name: "Confirm Log Out",
            exact: true,
          }),
        );

        await dialog
          .getByRole("button", {
            name: "Cancel",
            exact: true,
          })
          .click();

        // 5. Close using the Escape key.
        await page.keyboard.press("Escape");

        await expect(dialog).toHaveCount(0);

        await expect(opener).toHaveAttribute("aria-expanded", "false");

        // 6. Reopen and close using the close button.
        await opener.click();

        await expectDialogFits(page, dialog);

        await dialog
          .getByRole("button", {
            name: "Close",
            exact: true,
          })
          .click();

        await expect(dialog).toHaveCount(0);
      });
    }
  });
}
