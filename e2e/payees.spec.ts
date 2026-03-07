import { expect, test } from "./fixtures/auth"
import { injectAuthSession } from "./fixtures/auth"

function generatePayeeAddress(): `0x${string}` {
    const hex = Date.now().toString(16).padStart(40, "0").slice(-40)
    return `0x${hex}` as const
}

test.describe("payees page", () => {
    test("can add, edit, and remove a payee", async ({ page }) => {
        const address = generatePayeeAddress().toLowerCase()
        const label = "playwright-label"
        const updatedLabel = "playwright-label-updated"

        await injectAuthSession(page)
        await page.goto("/payees")
        await page.waitForLoadState("networkidle")

        await expect(page).toHaveURL(/\/payees$/)
        await expect(page.getByRole("heading", { name: "Payees" })).toBeVisible()

        await page.getByRole("button", { name: "Add Payee" }).click()
        const dialog = page.getByRole("dialog")
        await expect(dialog).toBeVisible()

        await dialog.getByPlaceholder("0x...").fill(address)
        await dialog.getByPlaceholder("e.g. Marketing wallet").fill(label)
        await dialog.getByPlaceholder("team | payroll").fill("e2e|payees")
        await dialog.getByRole("button", { name: "Add" }).click()

        await expect(dialog).not.toBeVisible({ timeout: 15_000 })

        const row = page.locator("tr", { hasText: address })
        await expect(row).toBeVisible({ timeout: 15_000 })
        await expect(row).toContainText(label)

        await row.getByRole("button", { name: "Edit" }).click()
        const editInput = row.getByPlaceholder("Label")
        await editInput.fill(updatedLabel)
        await row.getByRole("button", { name: "Save" }).click()
        await expect(row).toContainText(updatedLabel, { timeout: 15_000 })

        await row.getByRole("button", { name: "Remove" }).click()
        await row.getByRole("button", { name: "Confirm" }).click()
        await expect(row).toHaveCount(0, { timeout: 15_000 })
    })
})
