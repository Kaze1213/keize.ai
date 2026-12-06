import { test, expect } from "@playwright/test";

test.describe("KEIZE AI Workspace E2E", () => {
  test("renders welcome screen and toggles light/dark theme", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("One Workspace. Limitless Intelligence.")).toBeVisible();

    const html = page.locator("html");
    const themeBtn = page.getByRole("button", { name: "Toggle theme" });
    if (await themeBtn.isVisible()) {
      const hadDark = await html.evaluate((el) => el.classList.contains("dark"));
      await themeBtn.click();
      const hasDarkNow = await html.evaluate((el) => el.classList.contains("dark"));
      expect(hasDarkNow).toBe(!hadDark);
    }
  });

  test("navigates to login and registration pages", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: /Sign in to KEIZE AI/i })).toBeVisible();
    await page.getByRole("link", { name: /Create one/i }).click();
    await expect(page.getByRole("heading", { name: /Create your KEIZE AI account/i })).toBeVisible();
  });
});
