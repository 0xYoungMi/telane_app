import { expect, test } from "./fixtures/auth"
import { injectAuthSession } from "./fixtures/auth"

const ORG_NAME = "playwright test"

test.describe("create organization", () => {
    test("can create organization and stay on home page", async ({ page }) => {
        await injectAuthSession(page)
        await page.goto("/")
        await page.waitForLoadState("networkidle")

        const orgSelector = page.getByRole("combobox")
        await expect(orgSelector).toBeVisible()
        await orgSelector.click()

        const createNewOrgButton = page.getByRole("button", { name: "Create New Organization" })
        await expect(createNewOrgButton).toBeVisible()
        await createNewOrgButton.click()

        const createOrgDialog = page.getByRole("dialog")
        await expect(createOrgDialog).toBeVisible()

        const orgNameInput = createOrgDialog.getByLabel("Organization Name")
        await orgNameInput.fill(ORG_NAME)

        await createOrgDialog.getByRole("button", { name: "Create" }).click()

        await expect(createOrgDialog).not.toBeVisible({ timeout: 15_000 })
        await expect(page).toHaveURL(/\/$/)
        await expect(page.getByRole("combobox")).toContainText(ORG_NAME, { timeout: 15_000 })
        await expect(page.getByRole("heading", { name: "Recent Runs" })).toBeVisible()
    })
})
