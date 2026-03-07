import { expect, test } from "./fixtures/auth"
import { injectAuthSession } from "./fixtures/auth"

const runId = process.env.E2E_RUN_ID

test.describe("run detail", () => {
    test.skip(!runId, "E2E_RUN_ID is not provided")

    test("can open run detail page", async ({ page }) => {
        await injectAuthSession(page)
        await page.goto(`/runs/${runId}`)

        await expect(page).toHaveURL(new RegExp(`/runs/${runId}$`))
        await page.waitForLoadState("networkidle")
        await expect(page.getByRole("heading", { name: "Run Detail" })).toBeVisible({ timeout: 15_000 })
    })
})
