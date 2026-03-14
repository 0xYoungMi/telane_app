"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Layout } from "@/components/layout/layout"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table"
import { useOrgStore } from "@/stores/use-org-store"
import { useBillingStore } from "@/stores/use-billing-store"
import { CopyButton } from "@/components/common/copy-button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { DeleteOrganizationModal } from "@/components/orgs/delete-organization-modal"
import { TransferOwnershipModal } from "@/components/orgs/transfer-ownership-modal"
import { ChangePasswordModal } from "@/components/settings/change-password-modal"
import { useAuth } from "@/components/auth/auth-provider"
import dayjs from "dayjs"
import { useToastStore } from "@/stores/toast-store"
import {
    fetchOrganizationMembers,
    deleteOrganization,
    getOrgPolicyToggles,
    getOrgSpendingLimit,
    OrgMember,
    transferOrganizationOwnership,
    updateOrgPolicyToggles,
    updateOrgSpendingLimit,
} from "@/lib/api/org"

function formatDateTime(value?: string | Date | null): string {
    if (!value) return "—"
    return dayjs(value).format("YYYY年M月D日 HH:mm")
}

type PlanKey = "free" | "pro" | "unlimited"

export default function SettingsPage() {
    const router = useRouter()
    const { user } = useAuth()
    const { currentOrgId, organizations, refreshOrganizations } = useOrgStore()
    const { billingSnapshot, billingLoaded } = useBillingStore()
    const pushToast = useToastStore((state) => state.pushToast)

    const currentOrg = organizations.find((org) => org.id === currentOrgId)
    const isOwner = currentOrg?.role === "owner"
    const loadingOverview = Boolean(currentOrgId) && !billingLoaded
    const [spendingLimitEnabled, setSpendingLimitEnabled] = useState(false)
    const [runSpendingLimit, setRunSpendingLimit] = useState("0")
    const [itemSpendingLimit, setItemSpendingLimit] = useState("0")
    const [assetAllowlistEnabled, setAssetAllowlistEnabled] = useState(false)
    const [addressAllowlistEnabled, setAddressAllowlistEnabled] = useState(false)
    const [settingsLoading, setSettingsLoading] = useState(false)
    const [updatingSpendingToggle, setUpdatingSpendingToggle] = useState(false)
    const [updatingAssetToggle, setUpdatingAssetToggle] = useState(false)
    const [updatingAddressToggle, setUpdatingAddressToggle] = useState(false)
    const [savingRunLimit, setSavingRunLimit] = useState(false)
    const [savingItemLimit, setSavingItemLimit] = useState(false)
    const [transferModalOpen, setTransferModalOpen] = useState(false)
    const [transferCandidates, setTransferCandidates] = useState<OrgMember[]>([])
    const [loadingTransferMembers, setLoadingTransferMembers] = useState(false)
    const [transferringOwnership, setTransferringOwnership] = useState(false)
    const [deleteModalOpen, setDeleteModalOpen] = useState(false)
    const [changePasswordModalOpen, setChangePasswordModalOpen] = useState(false)
    const [deletingOrganization, setDeletingOrganization] = useState(false)
    const [deleteOrganizationError, setDeleteOrganizationError] = useState<string | null>(null)
    const settingsRequestIdRef = useRef(0)

    const renderGeneralValue = (value: string | null | undefined, className = "") => {
        if (loadingOverview) return <Skeleton className="h-5 w-[220px]" />
        return <span className={className}>{value && value.length > 0 ? value : "—"}</span>
    }

    const renderBillingValue = (value: string | null | undefined, className = "") => {
        if (loadingOverview) return <Skeleton className="h-5 w-[180px]" />
        return <span className={className}>{value && value.length > 0 ? value : "—"}</span>
    }

    const currentPlan = (billingSnapshot?.plan ?? "free") as PlanKey
    const canUseSpendingLimit = currentPlan === "pro" || currentPlan === "unlimited"
    const canUseAssetAllowlist = currentPlan === "unlimited"
    const canUseAddressAllowlist = currentPlan === "unlimited"
    const canUseOwnershipTransfer = currentPlan !== "free"
    const authProviders = Array.isArray(user?.app_metadata?.providers)
        ? (user?.app_metadata?.providers as string[])
        : []
    const canResetPassword = authProviders.includes("email") || user?.app_metadata?.provider === "email"

    const effectiveSpendingLimitEnabled = canUseSpendingLimit && spendingLimitEnabled
    const effectiveAssetAllowlistEnabled = canUseAssetAllowlist && assetAllowlistEnabled
    const effectiveAddressAllowlistEnabled = canUseAddressAllowlist && addressAllowlistEnabled

    useEffect(() => {
        if (!currentOrgId) {
            setSpendingLimitEnabled(false)
            setAssetAllowlistEnabled(false)
            setAddressAllowlistEnabled(false)
            setRunSpendingLimit("0")
            setItemSpendingLimit("0")
            return
        }

        const requestId = ++settingsRequestIdRef.current
        setSettingsLoading(true)

        Promise.all([getOrgPolicyToggles(currentOrgId), getOrgSpendingLimit(currentOrgId)])
            .then(([toggles, spending]) => {
                if (requestId !== settingsRequestIdRef.current) return
                setSpendingLimitEnabled(Boolean(toggles.spendingLimit))
                setAssetAllowlistEnabled(Boolean(toggles.assetAllowlist))
                setAddressAllowlistEnabled(Boolean(toggles.addressAllowlist))
                setRunSpendingLimit(spending.runLimit ?? "0")
                setItemSpendingLimit(spending.itemLimit ?? "0")
            })
            .catch((error) => {
                if (requestId !== settingsRequestIdRef.current) return
                pushToast({
                    tone: "error",
                    title: "Failed to load policy settings",
                    description: error instanceof Error ? error.message : "Please try again.",
                })
            })
            .finally(() => {
                if (requestId === settingsRequestIdRef.current) {
                    setSettingsLoading(false)
                }
            })
    }, [currentOrgId, pushToast])

    const normalizeLimitInput = (value: string): string => {
        const trimmed = value.trim()
        if (trimmed.length === 0) return "0"
        if (!/^[0-9]+$/.test(trimmed)) {
            throw new Error("Limit must be a non-negative integer in minimal unit")
        }
        return trimmed
    }

    const handleToggleSpendingLimit = async () => {
        if (!currentOrgId || !isOwner || updatingSpendingToggle) return
        const nextValue = !spendingLimitEnabled
        const prevValue = spendingLimitEnabled
        setSpendingLimitEnabled(nextValue)
        setUpdatingSpendingToggle(true)
        try {
            const toggles = await updateOrgPolicyToggles(currentOrgId, { spendingLimit: nextValue })
            setSpendingLimitEnabled(Boolean(toggles.spendingLimit))
        } catch (error) {
            setSpendingLimitEnabled(prevValue)
            pushToast({
                tone: "error",
                title: "Failed to update Spending Limit",
                description: error instanceof Error ? error.message : "Please try again.",
            })
        } finally {
            setUpdatingSpendingToggle(false)
        }
    }

    const handleToggleAssetAllowlist = async () => {
        if (!currentOrgId || !isOwner || updatingAssetToggle) return
        const nextValue = !assetAllowlistEnabled
        const prevValue = assetAllowlistEnabled
        setAssetAllowlistEnabled(nextValue)
        setUpdatingAssetToggle(true)
        try {
            const toggles = await updateOrgPolicyToggles(currentOrgId, { assetAllowlist: nextValue })
            setAssetAllowlistEnabled(Boolean(toggles.assetAllowlist))
        } catch (error) {
            setAssetAllowlistEnabled(prevValue)
            pushToast({
                tone: "error",
                title: "Failed to update Asset Allowlist",
                description: error instanceof Error ? error.message : "Please try again.",
            })
        } finally {
            setUpdatingAssetToggle(false)
        }
    }

    const handleToggleAddressAllowlist = async () => {
        if (!currentOrgId || !isOwner || updatingAddressToggle) return
        const nextValue = !addressAllowlistEnabled
        const prevValue = addressAllowlistEnabled
        setAddressAllowlistEnabled(nextValue)
        setUpdatingAddressToggle(true)
        try {
            const toggles = await updateOrgPolicyToggles(currentOrgId, { addressAllowlist: nextValue })
            setAddressAllowlistEnabled(Boolean(toggles.addressAllowlist))
        } catch (error) {
            setAddressAllowlistEnabled(prevValue)
            pushToast({
                tone: "error",
                title: "Failed to update Address Allowlist",
                description: error instanceof Error ? error.message : "Please try again.",
            })
        } finally {
            setUpdatingAddressToggle(false)
        }
    }

    const handleSaveRunLimit = async () => {
        if (!currentOrgId || !isOwner || savingRunLimit) return
        setSavingRunLimit(true)
        try {
            const normalized = normalizeLimitInput(runSpendingLimit)
            const updated = await updateOrgSpendingLimit(currentOrgId, { runLimit: normalized })
            setRunSpendingLimit(updated.runLimit ?? "0")
            setItemSpendingLimit(updated.itemLimit ?? "0")
            pushToast({
                tone: "success",
                title: "Run limit saved",
            })
        } catch (error) {
            pushToast({
                tone: "error",
                title: "Failed to save run limit",
                description: error instanceof Error ? error.message : "Please try again.",
            })
        } finally {
            setSavingRunLimit(false)
        }
    }

    const handleSaveItemLimit = async () => {
        if (!currentOrgId || !isOwner || savingItemLimit) return
        setSavingItemLimit(true)
        try {
            const normalized = normalizeLimitInput(itemSpendingLimit)
            const updated = await updateOrgSpendingLimit(currentOrgId, { itemLimit: normalized })
            setRunSpendingLimit(updated.runLimit ?? "0")
            setItemSpendingLimit(updated.itemLimit ?? "0")
            pushToast({
                tone: "success",
                title: "Item limit saved",
            })
        } catch (error) {
            pushToast({
                tone: "error",
                title: "Failed to save item limit",
                description: error instanceof Error ? error.message : "Please try again.",
            })
        } finally {
            setSavingItemLimit(false)
        }
    }

    const loadTransferCandidates = async () => {
        if (!currentOrgId) return
        setLoadingTransferMembers(true)
        try {
            const members = await fetchOrganizationMembers(currentOrgId)
            setTransferCandidates(members.filter((member) => member.status === "active" && member.role !== "owner"))
        } catch (error) {
            pushToast({
                tone: "error",
                title: "Failed to load members",
                description: error instanceof Error ? error.message : "Please try again.",
            })
            setTransferCandidates([])
        } finally {
            setLoadingTransferMembers(false)
        }
    }

    const openTransferModal = () => {
        if (!currentOrgId || !isOwner || !canUseOwnershipTransfer) return
        setTransferModalOpen(true)
        void loadTransferCandidates()
    }

    const openDeleteModal = () => {
        if (!currentOrgId || !isOwner) return
        setDeleteOrganizationError(null)
        setDeleteModalOpen(true)
    }

    const handleTransferOwnership = async (targetUserId: string) => {
        if (!currentOrgId || transferringOwnership) return
        setTransferringOwnership(true)
        try {
            await transferOrganizationOwnership(currentOrgId, targetUserId)
            await refreshOrganizations()
            setTransferModalOpen(false)
            pushToast({
                tone: "success",
                title: "Ownership transferred",
                description: "Organization owner has been updated.",
            })
        } catch (error) {
            pushToast({
                tone: "error",
                title: "Failed to transfer ownership",
                description: error instanceof Error ? error.message : "Please try again.",
            })
        } finally {
            setTransferringOwnership(false)
        }
    }

    const handleDeleteOrganization = async () => {
        if (!currentOrgId || !isOwner || deletingOrganization) return
        setDeletingOrganization(true)
        setDeleteOrganizationError(null)
        try {
            await deleteOrganization(currentOrgId)
            await refreshOrganizations()
            setDeleteModalOpen(false)
            pushToast({
                tone: "success",
                title: "Organization deleted",
            })
            router.push("/runs")
        } catch (error) {
            const message = error instanceof Error ? error.message : "Please try again."
            setDeleteOrganizationError(message)
            pushToast({
                tone: "error",
                title: "Failed to delete organization",
                description: message,
            })
        } finally {
            setDeletingOrganization(false)
        }
    }

    const renderRunsUsageValue = () => {
        const used = billingSnapshot?.quotaUsage?.runs
        const maxRuns = billingSnapshot?.capabilities?.["quota:max_runs_per_month"]
        if (typeof used !== "number" || typeof maxRuns !== "number") {
            return "—"
        }
        if (maxRuns === -1) {
            return `${used} / Unlimited`
        }
        return `${used} / ${maxRuns}`
    }

    return (
        <Layout>
            <div>
                <div className="h-14 flex items-center justify-between px-4 bg-background">
                    <h1 className="tempo-text-card-title">Settings</h1>
                </div>

                <div>
                    <div className="h-10 px-4 bg-background flex items-center justify-between border-t border-[var(--tempo-border)] rounded-t-xl">
                        <h2 className="text-[13px] tracking-wider tempo-mono tempo-muted uppercase">General & Plan</h2>
                        <Button
                            variant="ghost"
                            className="h-8 px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 hover:!text-[var(--tempo-blue)] cursor-pointer shrink-0"
                            onClick={() => router.push("/plan")}
                        >
                            Go to Plan
                        </Button>
                    </div>
                    <Table className="table-fixed border-separate border-spacing-0 text-sm">
                        {/* <TableHeader className="[&_tr]:border-none">
                            <TableRow className="hover:bg-transparent border-none">
                                <TableHead className="px-4 h-10 w-[260px] tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] first:rounded-tl-xl">Field</TableHead>
                                <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] last:rounded-tr-xl">Value</TableHead>
                            </TableRow>
                        </TableHeader> */}
                        <TableBody className="[&_tr]:border-none">
                            <TableRow className="h-14 border-none hover:bg-transparent">
                                <TableCell className="px-4 text-[13px] tempo-mono tempo-muted border-t border-[var(--tempo-border)] first:rounded-tl-xl">Organization Name</TableCell>
                                <TableCell className="px-4 border-t border-[var(--tempo-border)] last:rounded-tr-xl">
                                    {loadingOverview ? (
                                        <Skeleton className="h-5 w-[220px]" />
                                    ) : (
                                        <div className="inline-flex items-center gap-2 max-w-full">
                                            <span className="truncate">{currentOrg?.name || "—"}</span>
                                            {currentOrg?.name ? (
                                                <CopyButton value={currentOrg.name} ariaLabel="Copy organization name" title="Copy organization name" />
                                            ) : null}
                                        </div>
                                    )}
                                </TableCell>
                            </TableRow>
                            <TableRow className="h-14 border-none hover:bg-transparent">
                                <TableCell className="px-4 text-[13px] tempo-mono tempo-muted border-t border-dashed border-[var(--tempo-border)]">Slug</TableCell>
                                <TableCell className="px-4 tempo-mono tabular-nums border-t border-dashed border-[var(--tempo-border)]">
                                    {loadingOverview ? (
                                        <Skeleton className="h-5 w-[220px]" />
                                    ) : (
                                        <div className="inline-flex items-center gap-2 max-w-full">
                                            <span className="tempo-mono tabular-nums truncate">{currentOrg?.slug || "—"}</span>
                                            {currentOrg?.slug ? (
                                                <CopyButton value={currentOrg.slug} ariaLabel="Copy organization slug" title="Copy organization slug" />
                                            ) : null}
                                        </div>
                                    )}
                                </TableCell>
                            </TableRow>
                            <TableRow className="h-14 border-none hover:bg-transparent">
                                <TableCell className="px-4 text-[13px] tempo-mono tempo-muted border-t border-dashed border-[var(--tempo-border)]">Organization ID</TableCell>
                                <TableCell className="px-4 tempo-mono tabular-nums tempo-muted border-t border-dashed border-[var(--tempo-border)]">
                                    {renderGeneralValue(currentOrg?.id, "tempo-mono tabular-nums tempo-muted")}
                                </TableCell>
                            </TableRow>
                            <TableRow className="h-14 border-none hover:bg-transparent">
                                <TableCell className="px-4 text-[13px] tempo-mono tempo-muted border-t border-dashed border-[var(--tempo-border)]">Plan</TableCell>
                                <TableCell className="px-4 uppercase border-t border-dashed border-[var(--tempo-border)]">
                                    {renderBillingValue(billingSnapshot?.plan, "uppercase")}
                                </TableCell>
                            </TableRow>
                            <TableRow className="h-14 border-none hover:bg-transparent">
                                <TableCell className="px-4 text-[13px] tempo-mono tempo-muted border-t border-dashed border-[var(--tempo-border)]">Period</TableCell>
                                <TableCell className="px-4 tempo-muted tempo-mono tabular-nums border-t border-dashed border-[var(--tempo-border)]">
                                    {loadingOverview ? (
                                        <Skeleton className="h-5 w-[260px]" />
                                    ) : (
                                        `${formatDateTime(billingSnapshot?.period?.start)} ~ ${formatDateTime(billingSnapshot?.period?.end)}`
                                    )}
                                </TableCell>
                            </TableRow>
                            <TableRow className="h-14 border-none hover:bg-transparent">
                                <TableCell className="px-4 text-[13px] tempo-mono tempo-muted border-t border-dashed border-[var(--tempo-border)]">Runs Usage</TableCell>
                                <TableCell className="px-4 tempo-muted tempo-mono tabular-nums border-t border-dashed border-[var(--tempo-border)]">
                                    {loadingOverview ? <Skeleton className="h-5 w-[180px]" /> : renderRunsUsageValue()}
                                </TableCell>
                            </TableRow>
                        </TableBody>
                    </Table>
                </div>

                <div>
                    <div className="h-10 px-4 bg-background flex items-center border-t border-[var(--tempo-border)] rounded-t-xl">
                        <h2 className="text-[13px] tracking-wider tempo-mono tempo-muted uppercase">Organization Controls</h2>
                    </div>
                    <Table className="table-fixed border-separate border-spacing-0 text-sm">
                        <TableBody className="[&_tr]:border-none">
                            <TableRow className="h-16 border-none hover:bg-transparent">
                                <TableCell className="px-4 border-t border-[var(--tempo-border)] first:rounded-tl-xl last:rounded-tr-xl">
                                    <div className="flex items-center justify-between gap-4">
                                        <div className="min-w-0">
                                            <p className="text-[14px] leading-[20px]">Spending Limit</p>
                                            <p className="text-[12px] leading-[18px] tempo-muted">
                                                Enforce max amount per run and/or per item.
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                            <Switch
                                                checked={effectiveSpendingLimitEnabled}
                                                onCheckedChange={() => void handleToggleSpendingLimit()}
                                                disabled={!isOwner || !currentOrgId || !canUseSpendingLimit || settingsLoading || updatingSpendingToggle}
                                                aria-label="Toggle spending limit"
                                            />
                                        </div>
                                    </div>
                                </TableCell>
                            </TableRow>
                            {effectiveSpendingLimitEnabled ? (
                                <>
                                    <TableRow className="h-14 border-none hover:bg-transparent">
                                        <TableCell className="px-4 border-t border-dashed border-[var(--tempo-border)]">
                                            <div className="flex items-center justify-between gap-4">
                                                <div className="min-w-0">
                                                    <p className="text-[13px] leading-[18px] tempo-mono tempo-muted pl-4">Run Limit</p>
                                                    <p className="text-[12px] leading-[18px] tempo-muted pl-4">Maximum total amount per run. Set 0 for no limit.</p>
                                                </div>
                                                <div className="inline-flex items-center gap-2 shrink-0 ml-auto">
                                                    <Input
                                                        value={runSpendingLimit}
                                                        onChange={(e) => {
                                                            const next = e.target.value.trim()
                                                            if (/^[0-9]*$/.test(next)) {
                                                                setRunSpendingLimit(next)
                                                            }
                                                        }}
                                                        className="w-[180px] h-9 tempo-input tempo-mono tabular-nums"
                                                        placeholder="0"
                                                        disabled={!isOwner || !currentOrgId || settingsLoading || savingRunLimit}
                                                    />
                                                    <Button
                                                        variant="ghost"
                                                        className="h-8 px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 hover:!text-[var(--tempo-blue)] cursor-pointer shrink-0"
                                                        disabled={!isOwner || !currentOrgId || settingsLoading || savingRunLimit}
                                                        onClick={() => void handleSaveRunLimit()}
                                                    >
                                                        {savingRunLimit ? "Saving..." : "Save"}
                                                    </Button>
                                                </div>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                    <TableRow className="h-14 border-none hover:bg-transparent">
                                        <TableCell className="px-4 border-t border-dashed border-[var(--tempo-border)]">
                                            <div className="flex items-center justify-between gap-4">
                                                <div className="min-w-0">
                                                    <p className="text-[13px] leading-[18px] tempo-mono tempo-muted pl-4">Item Limit</p>
                                                    <p className="text-[12px] leading-[18px] tempo-muted pl-4">Maximum amount per single item. Set 0 for no limit.</p>
                                                </div>
                                                <div className="inline-flex items-center gap-2 shrink-0 ml-auto">
                                                    <Input
                                                        value={itemSpendingLimit}
                                                        onChange={(e) => {
                                                            const next = e.target.value.trim()
                                                            if (/^[0-9]*$/.test(next)) {
                                                                setItemSpendingLimit(next)
                                                            }
                                                        }}
                                                        className="w-[180px] h-9 tempo-input tempo-mono tabular-nums"
                                                        placeholder="0"
                                                        disabled={!isOwner || !currentOrgId || settingsLoading || savingItemLimit}
                                                    />
                                                    <Button
                                                        variant="ghost"
                                                        className="h-8 px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 hover:!text-[var(--tempo-blue)] cursor-pointer shrink-0"
                                                        disabled={!isOwner || !currentOrgId || settingsLoading || savingItemLimit}
                                                        onClick={() => void handleSaveItemLimit()}
                                                    >
                                                        {savingItemLimit ? "Saving..." : "Save"}
                                                    </Button>
                                                </div>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                </>
                            ) : null}

                            <TableRow className="h-16 border-none hover:bg-transparent">
                                <TableCell className="px-4 border-t border-dashed border-[var(--tempo-border)]">
                                    <div className="flex items-center justify-between gap-4">
                                        <div className="min-w-0">
                                            <p className="text-[14px] leading-[20px]">Asset Allowlist</p>
                                            <p className="text-[12px] leading-[18px] tempo-muted">
                                                Restrict runs to approved tokens.
                                            </p>
                                        </div>
                                        <Switch
                                            checked={effectiveAssetAllowlistEnabled}
                                            onCheckedChange={() => void handleToggleAssetAllowlist()}
                                            disabled={!isOwner || !currentOrgId || !canUseAssetAllowlist || settingsLoading || updatingAssetToggle}
                                            aria-label="Toggle asset allowlist"
                                        />
                                    </div>
                                </TableCell>
                            </TableRow>
                            {effectiveAssetAllowlistEnabled ? (
                                <TableRow className="h-14 border-none hover:bg-transparent">
                                    <TableCell className="px-4 border-t border-dashed border-[var(--tempo-border)]">
                                        <div className="flex items-center justify-between gap-4">
                                            <div className="min-w-0">
                                                <p className="text-[12px] leading-[18px] tempo-muted pl-4">Manage approved tokens in allowlist.</p>
                                            </div>
                                            <Button
                                                variant="ghost"
                                                className="h-8 px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 hover:!text-[var(--tempo-blue)] cursor-pointer shrink-0"
                                                disabled={!isOwner || !currentOrgId || settingsLoading || updatingAssetToggle}
                                                onClick={() => router.push("/settings/asset-allowlist")}
                                            >
                                                Manage
                                            </Button>
                                        </div>
                                    </TableCell>
                                </TableRow>
                            ) : null}

                            <TableRow className="h-16 border-none hover:bg-transparent">
                                <TableCell className="px-4 border-t border-dashed border-[var(--tempo-border)]">
                                    <div className="flex items-center justify-between gap-4">
                                        <div className="min-w-0">
                                            <p className="text-[14px] leading-[20px]">Address Allowlist</p>
                                            <p className="text-[12px] leading-[18px] tempo-muted">Allow recipients from active payees only.</p>
                                        </div>
                                        <Switch
                                            checked={effectiveAddressAllowlistEnabled}
                                            onCheckedChange={() => void handleToggleAddressAllowlist()}
                                            disabled={!isOwner || !currentOrgId || !canUseAddressAllowlist || settingsLoading || updatingAddressToggle}
                                            aria-label="Toggle address allowlist"
                                        />
                                    </div>
                                </TableCell>
                            </TableRow>
                            {effectiveAddressAllowlistEnabled ? (
                                <TableRow className="h-14 border-none hover:bg-transparent">
                                    <TableCell className="px-4 border-t border-dashed border-[var(--tempo-border)]">
                                        <div className="flex items-center justify-between gap-4">
                                            <div className="min-w-0">
                                                <p className="text-[12px] leading-[18px] tempo-muted pl-4">Manage active payees used by address allowlist.</p>
                                            </div>
                                            <Button
                                                variant="ghost"
                                                className="h-8 px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 hover:!text-[var(--tempo-blue)] cursor-pointer shrink-0"
                                                disabled={!isOwner || !currentOrgId || settingsLoading || updatingAddressToggle}
                                                onClick={() => router.push("/payees")}
                                            >
                                                Manage
                                            </Button>
                                        </div>
                                    </TableCell>
                                </TableRow>
                            ) : null}

                            <TableRow className="h-16 border-none hover:bg-transparent">
                                <TableCell className="px-4 border-t border-dashed border-[var(--tempo-border)]">
                                    <div className="flex items-center justify-between gap-4">
                                        <div className="min-w-0">
                                            <p className="text-[14px] leading-[20px]">Ownership Transfer</p>
                                            <p className="text-[12px] leading-[18px] tempo-muted">Transfer owner role to another active member.</p>
                                        </div>
                                        <Button
                                            variant="outline"
                                            className="tempo-btn-secondary cursor-pointer shrink-0"
                                            disabled={!isOwner || !currentOrgId || !canUseOwnershipTransfer}
                                            onClick={openTransferModal}
                                        >
                                            Transfer
                                        </Button>
                                    </div>
                                </TableCell>
                            </TableRow>

                            <TableRow className="h-16 border-none hover:bg-transparent">
                                <TableCell className="px-4 border-t border-dashed border-[var(--tempo-border)] last:rounded-b-xl">
                                    <div className="flex items-center justify-between gap-4">
                                        <div className="min-w-0">
                                            <p className="text-[14px] leading-[20px]">Delete Organization</p>
                                            <p className="text-[12px] leading-[18px] tempo-muted">Permanently delete this organization and all related data.</p>
                                        </div>
                                        <Button
                                            variant="outline"
                                            className="tempo-btn-secondary cursor-pointer shrink-0 border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
                                            disabled={!isOwner || !currentOrgId || deletingOrganization}
                                            onClick={openDeleteModal}
                                        >
                                            Delete
                                        </Button>
                                    </div>
                                </TableCell>
                            </TableRow>
                        </TableBody>
                    </Table>
                </div>

                <div>
                    <div className="h-10 px-4 bg-background flex items-center border-t border-[var(--tempo-border)] rounded-t-xl">
                        <h2 className="text-[13px] tracking-wider tempo-mono tempo-muted uppercase">Account Controls</h2>
                    </div>
                    <Table className="table-fixed border-separate border-spacing-0 text-sm">
                        <TableBody className="[&_tr]:border-none">
                            <TableRow className="h-16 border-none hover:bg-transparent">
                                <TableCell className="px-4 border-t border-[var(--tempo-border)] first:rounded-tl-xl last:rounded-tr-xl rounded-b-xl">
                                    <div className="flex items-center justify-between gap-4">
                                        <div className="min-w-0">
                                            <p className="text-[14px] leading-[20px]">Change Password</p>
                                            <p className="text-[12px] leading-[18px] tempo-muted">
                                                {canResetPassword
                                                    ? "Update your account password for email sign-in."
                                                    : "This account is managed by Google sign-in."}
                                            </p>
                                        </div>
                                        <Button
                                            variant="outline"
                                            className="tempo-btn-secondary cursor-pointer shrink-0"
                                            onClick={() => setChangePasswordModalOpen(true)}
                                            disabled={!canResetPassword}
                                        >
                                            Change
                                        </Button>
                                    </div>
                                </TableCell>
                            </TableRow>
                        </TableBody>
                    </Table>
                </div>
            </div>
            <TransferOwnershipModal
                open={transferModalOpen}
                onOpenChange={setTransferModalOpen}
                members={transferCandidates}
                loadingMembers={loadingTransferMembers}
                isSubmitting={transferringOwnership}
                onConfirm={(targetUserId) => void handleTransferOwnership(targetUserId)}
            />
            <DeleteOrganizationModal
                open={deleteModalOpen}
                onOpenChange={(next) => {
                    if (!next) {
                        setDeleteOrganizationError(null)
                    }
                    setDeleteModalOpen(next)
                }}
                organizationName={currentOrg?.name ?? ""}
                organizationSlug={currentOrg?.slug ?? ""}
                isSubmitting={deletingOrganization}
                errorMessage={deleteOrganizationError}
                onConfirm={() => void handleDeleteOrganization()}
            />
            <ChangePasswordModal
                open={changePasswordModalOpen}
                onOpenChange={setChangePasswordModalOpen}
                onUpdated={() => {
                    pushToast({
                        tone: "success",
                        title: "Password updated",
                    })
                }}
            />
        </Layout>
    )
}
