import { test, expect } from "@playwright/test";
import { createTestAccount, loginAs } from "./helpers/testAccounts.js";

const VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 768, height: 1024 },
  { width: 1024, height: 1366 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];

const DASHBOARDS = [
  {
    role: "recipient",
    navigation: "Browse Food",
    container: ".recipient-browse-page",
  },
  {
    role: "business",
    navigation: "Food Listings",
    container: ".business-dashboard",
  },
  {
    role: "volunteer",
    navigation: "Volunteer Deliveries",
    container: ".volunteer-deliveries",
  },
  {
    role: "admin",
    navigation: "Admin Dashboard",
    container: ".admin-layout",
  },
];

async function expectNoHorizontalOverflow(page) {
  await page.evaluate(() => document.fonts.ready);

  const dimensions = await page.evaluate(() => ({
    viewportWidth: document.documentElement.clientWidth,
    contentWidth: document.documentElement.scrollWidth,
  }));

  expect(
    dimensions.contentWidth,
    `Content width ${dimensions.contentWidth}px exceeds viewport width ${dimensions.viewportWidth}px`,
  ).toBeLessThanOrEqual(dimensions.viewportWidth);
}

async function expectResponsiveNavigation(page) {
  const navigation = page.getByRole("navigation", {
    name: "Main navigation",
    exact: true,
  });

  await expect(navigation).toBeVisible();

  const buttons = await navigation.getByRole("button").evaluateAll((elements) =>
    elements.map((element) => {
      const rect = element.getBoundingClientRect();

      return {
        label: element.getAttribute("aria-label"),
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
        viewportWidth: document.documentElement.clientWidth,
        viewportHeight: window.innerHeight,
      };
    }),
  );

  expect(buttons.length).toBeGreaterThan(0);

  for (const button of buttons) {
    expect(button.left, button.label).toBeGreaterThanOrEqual(-1);

    expect(button.right, button.label).toBeLessThanOrEqual(
      button.viewportWidth + 1,
    );

    expect(button.top, button.label).toBeGreaterThanOrEqual(-1);

    expect(button.bottom, button.label).toBeLessThanOrEqual(
      button.viewportHeight + 1,
    );

    expect(button.height, button.label).toBeGreaterThanOrEqual(44);
  }
}

for (const viewport of VIEWPORTS) {
  test.describe(`Authenticated dashboards at ${viewport.width}px`, () => {
    test.use({ viewport });

    for (const dashboard of DASHBOARDS) {
      test(`${dashboard.role} dashboard is responsive`, async ({
        page,
        request,
      }) => {
        const account = await createTestAccount(request, dashboard.role);

        await loginAs(page, account);

        const navigation = page.getByRole("navigation", {
          name: "Main navigation",
          exact: true,
        });

        const dashboardButton = navigation.getByRole("button", {
          name: dashboard.navigation,
          exact: true,
        });

        await expect(dashboardButton).toBeVisible({
          timeout: 15000,
        });

        await dashboardButton.click();

        await expect(page.locator(dashboard.container)).toBeVisible({
          timeout: 15000,
        });

        await expectNoHorizontalOverflow(page);

        await expectResponsiveNavigation(page);
      });
    }
  });
}
// US47: Responsive layouts with increased text sizes

const ACCESSIBLE_VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
];

for (const viewport of ACCESSIBLE_VIEWPORTS) {
  test.describe(`Large text at ${viewport.width}px`, () => {
    test.use({ viewport });

    for (const dashboard of DASHBOARDS) {
      test(`${dashboard.role} supports extra large text`, async ({
        page,
        request,
      }) => {
        // Apply the largest supported text size.
        await page.addInitScript(() => {
          localStorage.setItem("replate_text_size", "xlarge");
        });

        const account = await createTestAccount(request, dashboard.role);

        await loginAs(page, account);

        const navigation = page.getByRole("navigation", {
          name: "Main navigation",
          exact: true,
        });

        const dashboardButton = navigation.getByRole("button", {
          name: dashboard.navigation,
          exact: true,
        });

        await expect(dashboardButton).toBeVisible({
          timeout: 15000,
        });

        await dashboardButton.click();

        await expect(page.locator(dashboard.container)).toBeVisible({
          timeout: 15000,
        });

        // Confirm that the accessibility setting was applied.
        await expect(page.locator("html")).toHaveCSS("font-size", "24px");

        await expectNoHorizontalOverflow(page);

        await expectResponsiveNavigation(page);
      });
    }
  });
}
