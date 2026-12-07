import { test, expect } from "@playwright/test";

const VIEWPORTS = [
  { name: "Small mobile", width: 320, height: 568 },
  { name: "Mobile", width: 375, height: 667 },
  { name: "Standard mobile", width: 390, height: 844 },
  { name: "Large mobile", width: 430, height: 932 },
  { name: "Tablet", width: 768, height: 1024 },
  { name: "Large tablet", width: 1024, height: 1366 },
  { name: "Laptop", width: 1280, height: 800 },
  { name: "Desktop", width: 1440, height: 900 },
  { name: "Large desktop", width: 1920, height: 1080 },
];

async function expectNoHorizontalOverflow(page) {
  const dimensions = await page.evaluate(() => ({
    viewportWidth: document.documentElement.clientWidth,
    contentWidth: document.documentElement.scrollWidth,
  }));

  expect(
    dimensions.contentWidth,
    `Page width ${dimensions.contentWidth}px exceeds viewport width ${dimensions.viewportWidth}px`,
  ).toBeLessThanOrEqual(dimensions.viewportWidth);
}

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.name} (${viewport.width}px)`, () => {
    test.use({
      viewport: {
        width: viewport.width,
        height: viewport.height,
      },
    });

    test("Home page renders without horizontal overflow", async ({ page }) => {
      await page.goto("/");

      await expect(page.locator("h1").first()).toBeVisible();

      await page.evaluate(() => document.fonts.ready);

      await expectNoHorizontalOverflow(page);
    });
  });
}
// US47: Responsive public forms

const PUBLIC_FORMS = [
  {
    name: "Login",
    navigate: async (page) => {
      await page
        .locator(".home-nav-actions")
        .getByRole("button", { name: "Log in", exact: true })
        .click();
    },
    container: ".login-card",
  },
  {
    name: "Recipient registration",
    navigate: async (page) => {
      await page
        .locator(".home-nav-actions")
        .getByRole("button", { name: "Get started", exact: true })
        .click();
    },
    container: ".register-card",
  },
  {
    name: "Business registration",
    navigate: async (page) => {
      await page.getByRole("button", { name: "I run a business" }).click();
    },
    container: ".register-card",
  },
  {
    name: "Volunteer registration",
    navigate: async (page) => {
      await page
        .locator(".home-role-card")
        .filter({ hasText: "Volunteers" })
        .click();
    },
    container: ".register-card",
  },
  {
    name: "Forgot password",
    navigate: async (page) => {
      await page
        .locator(".home-nav-actions")
        .getByRole("button", { name: "Log in", exact: true })
        .click();

      await page.getByRole("button", { name: "Forgot Password?" }).click();
    },
    container: ".forgot-password-card",
  },
];

async function expectFormControlsWithinViewport(page, container) {
  const controls = await page
    .locator(container)
    .locator("input, select, textarea, button")
    .evaluateAll((elements) => {
      const viewportWidth = document.documentElement.clientWidth;

      return elements
        .filter((element) => element.getClientRects().length > 0)
        .map((element) => {
          const rect = element.getBoundingClientRect();

          return {
            element: element.id || element.textContent || element.tagName,
            left: rect.left,
            right: rect.right,
            viewportWidth,
          };
        });
    });

  expect(controls.length).toBeGreaterThan(0);

  for (const control of controls) {
    expect(
      control.left,
      `${control.element} extends beyond the left edge`,
    ).toBeGreaterThanOrEqual(-1);

    expect(
      control.right,
      `${control.element} extends beyond the right edge`,
    ).toBeLessThanOrEqual(control.viewportWidth + 1);
  }
}

for (const viewport of VIEWPORTS) {
  test.describe(`Public forms at ${viewport.width}px`, () => {
    test.use({
      viewport: {
        width: viewport.width,
        height: viewport.height,
      },
    });

    for (const form of PUBLIC_FORMS) {
      test(`${form.name} renders without horizontal overflow`, async ({
        page,
      }) => {
        await page.goto("/");

        await expect(page.locator(".home-page")).toBeVisible();

        await form.navigate(page);

        await expect(page.locator(form.container)).toBeVisible();

        await expect(
          page.locator(form.container).locator("form"),
        ).toBeVisible();

        await page.evaluate(() => document.fonts.ready);

        await expectNoHorizontalOverflow(page);

        await expectFormControlsWithinViewport(page, form.container);
      });
    }
  });
}
