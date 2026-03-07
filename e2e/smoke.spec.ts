import { expect, test } from "./fixtures/auth"
import { injectAuthSession } from "./fixtures/auth"

test("app shell loads", async ({ page }) => {
    await injectAuthSession(page)
    await page.goto("/")

    await expect(page.locator("body")).toBeVisible()
})

test("runs page loads", async ({ page }) => {
    await injectAuthSession(page)
    await page.goto("/runs")

    await expect(page.locator("body")).toContainText(/run|runs/i)
})
