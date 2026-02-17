"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Layout } from "@/components/layout/layout"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useOrgStore } from "@/stores/use-org-store"
import { useBillingStore } from "@/stores/use-billing-store"
import { CopyButton } from "@/components/common/copy-button"
import { Input } from "@/components/ui/input"
import dayjs from "dayjs"
import { Check, Minus } from "lucide-react"

function formatDateTime(value?: string | Date | null): string {
    if (!value) return "—"
    return dayjs(value).format("YYYY年M月D日 HH:mm")
}

type PlanKey = "free" | "pro" | "unlimited"
type PlanCapabilityValue = boolean | number

const PLAN_CAPABILITY_BASELINE: Record<string, { free: PlanCapabilityValue; pro: PlanCapabilityValue; unlimited: PlanCapabilityValue }> = {
    "item:bulk_import": { free: false, pro: true, unlimited: true },
    "asset:custom_token": { free: false, pro: true, unlimited: true },
    "asset:multi_asset": { free: false, pro: false, unlimited: true },
    "quota:max_items_per_run": { free: 50, pro: 400, unlimited: 400 },
    "quota:max_runs_per_month": { free: 10, pro: 100, unlimited: -1 },
    "quota:max_transaction_amount": { free: 1000, pro: 50000, unlimited: -1 },
    "quota:max_run_amount": { free: 5000, pro: 200000, unlimited: -1 },
    "advanced:batch_call": { free: true, pro: true, unlimited: true },
    "advanced:custom_metadata": { free: false, pro: true, unlimited: true },
    "advanced:fee_token": { free: false, pro: true, unlimited: true },
    "advanced:fee_sponsorship": { free: false, pro: false, unlimited: true },
    "advanced:access_keys": { free: true, pro: true, unlimited: true },
    "advanced:concurrent_tx": { free: false, pro: false, unlimited: true },
    "advanced:scheduled_tx": { free: false, pro: true, unlimited: true },
    "advanced:priority_lane": { free: false, pro: true, unlimited: true },
    "advanced:blockspace": { free: false, pro: true, unlimited: true },
    "advanced:tip403_transfer_policy": { free: false, pro: false, unlimited: true },
    "advanced:tip1004_permit": { free: false, pro: false, unlimited: true },
    "org:approve_join_request": { free: false, pro: true, unlimited: true },
    "org:invite_member": { free: false, pro: true, unlimited: true },
    "org:remove_member": { free: false, pro: true, unlimited: true },
    "org:update_member_role": { free: false, pro: true, unlimited: true },
    "workflow:maker_checker": { free: false, pro: true, unlimited: true },
    "integration:api_access": { free: true, pro: true, unlimited: true },
    "audit:export_csv": { free: true, pro: true, unlimited: true },
    "audit:immutable_logs": { free: false, pro: true, unlimited: true },
    "audit:legal_evidence_package": { free: false, pro: false, unlimited: true },
    "policy:spending_limit": { free: false, pro: true, unlimited: true },
    "policy:asset_allowlist": { free: false, pro: false, unlimited: true },
    "policy:address_allowlist": { free: false, pro: false, unlimited: true },
}

const HIDDEN_CAPABILITY_KEYS = new Set([
    "advanced:fee_sponsorship",
    "advanced:access_keys",
    "org:invite_member",
])

const MOCK_ALLOWLIST_ACTIVE_COUNT = 2

export default function SettingsPage() {
    const router = useRouter()
    const { currentOrgId, organizations, organizationsLoaded } = useOrgStore()
    const { billingSnapshot, billingLoaded } = useBillingStore()

    const currentOrg = organizations.find((org) => org.id === currentOrgId)
    const isOwner = currentOrg?.role === "owner"
    const loadingGeneral = !organizationsLoaded
    const loadingBilling = organizationsLoaded && !!currentOrgId && !billingLoaded
    const [spendingLimit, setSpendingLimit] = useState("50000")
    const [assetAllowlistEnabled, setAssetAllowlistEnabled] = useState(false)
    const [addressAllowlistEnabled, setAddressAllowlistEnabled] = useState(false)
    const activeAllowlistCount = MOCK_ALLOWLIST_ACTIVE_COUNT

    const renderGeneralValue = (value: string | null | undefined, className = "") => {
        if (loadingGeneral) return <Skeleton className="h-5 w-[220px]" />
        return <span className={className}>{value && value.length > 0 ? value : "—"}</span>
    }

    const renderBillingValue = (value: string | null | undefined, className = "") => {
        if (loadingBilling) return <Skeleton className="h-5 w-[180px]" />
        return <span className={className}>{value && value.length > 0 ? value : "—"}</span>
    }

    const capabilityEntries = billingSnapshot?.capabilities
        ? Object.entries(billingSnapshot.capabilities).filter(([key]) => !HIDDEN_CAPABILITY_KEYS.has(key))
        : []

    const capabilityLabelMap: Record<string, string> = {
        "item:bulk_import": "Bulk Import",
        "asset:custom_token": "Custom Token",
        "asset:multi_asset": "Multi Asset Run",
        "advanced:batch_call": "Batch Calls",
        "advanced:custom_metadata": "Custom Metadata",
        "advanced:fee_token": "Fee Token",
        "advanced:fee_sponsorship": "Fee Sponsorship",
        "advanced:access_keys": "Access Keys",
        "advanced:concurrent_tx": "Concurrent Transactions",
        "advanced:scheduled_tx": "Scheduled Transactions",
        "advanced:priority_lane": "Priority Lane",
        "advanced:blockspace": "Advanced Blockspace",
        "advanced:tip403_transfer_policy": "TIP-403 Transfer Policy",
        "advanced:tip1004_permit": "TIP-1004 Permit",
        "org:approve_join_request": "Approve Join Request",
        "org:invite_member": "Invite Member",
        "org:remove_member": "Remove Member",
        "org:update_member_role": "Update Member Role",
        "workflow:maker_checker": "Maker-Checker Workflow",
        "integration:api_access": "API Access",
        "audit:export_csv": "CSV Export",
        "audit:immutable_logs": "Immutable Logs",
        "audit:legal_evidence_package": "Legal Evidence Package",
        "quota:max_items_per_run": "Max Items Per Run",
        "quota:max_runs_per_month": "Max Runs Per Month",
        "quota:max_recipients_per_month": "Max Recipients Per Month",
        "quota:max_transaction_amount": "Max Transaction Amount",
        "quota:max_run_amount": "Max Run Amount",
        "policy:spending_limit": "Spending Limit",
        "policy:asset_allowlist": "Asset Allowlist",
        "policy:address_allowlist": "Address Allowlist",
    }

    const currentPlan = (billingSnapshot?.plan ?? "free") as PlanKey

    const formatQuotaNumber = (value: number) => new Intl.NumberFormat("en-US").format(value)

    const renderCapabilityValue = (value: unknown, key?: string) => {
        if (typeof value === "boolean") {
            return (
                <span className="inline-flex h-4 w-4 items-center justify-center">
                    {value ? <Check className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5 tempo-muted" />}
                </span>
            )
        }
        if (typeof value === "number") {
            if (value === -1) return "Unlimited"
            if (key === "quota:max_transaction_amount" || key === "quota:max_run_amount") {
                return formatQuotaNumber(value)
            }
            return String(value)
        }
        return "—"
    }

    const renderPlanCapabilityValue = (key: string, plan: PlanKey) => {
        const value = PLAN_CAPABILITY_BASELINE[key]?.[plan]
        if (value === undefined) return "—"
        return renderCapabilityValue(value, key)
    }

    const isCurrentPlanColumn = (plan: PlanKey) => !loadingBilling && plan === currentPlan
    const currentPlanColumnClass = (plan: PlanKey) =>
        isCurrentPlanColumn(plan) ? "bg-muted/30 border-x border-[var(--tempo-border)]" : ""

    return (
        <Layout>
            <div className="space-y-4">
                <div className="h-14 flex items-center justify-between px-4 bg-background">
                    <h1 className="tempo-text-card-title">Settings</h1>
                    <div className="flex items-center gap-3">
                        <Button variant="outline" className="tempo-btn cursor-pointer" disabled>
                            Save Changes
                        </Button>
                    </div>
                </div>

                <div>
                    <div className="h-10 px-4 bg-background flex items-center border-t border-[var(--tempo-border)] rounded-t-xl">
                        <h2 className="text-[13px] tracking-wider tempo-mono tempo-muted uppercase">General</h2>
                    </div>
                    <Table className="table-fixed border-separate border-spacing-0 text-sm">
                        <TableHeader className="[&_tr]:border-none">
                            <TableRow className="hover:bg-transparent border-none">
                                <TableHead className="px-4 h-10 w-[260px] tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] first:rounded-tl-xl">Field</TableHead>
                                <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] last:rounded-tr-xl">Value</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody className="[&_tr]:border-none">
                            <TableRow className="h-14 border-none hover:bg-transparent">
                                <TableCell className="px-4 text-[13px] tempo-mono tempo-muted border-t border-[var(--tempo-border)] first:rounded-tl-xl">Organization Name</TableCell>
                                <TableCell className="px-4 border-t border-[var(--tempo-border)] last:rounded-tr-xl">
                                    {loadingGeneral ? (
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
                                <TableCell className="px-4 font-mono border-t border-dashed border-[var(--tempo-border)]">
                                    {loadingGeneral ? (
                                        <Skeleton className="h-5 w-[220px]" />
                                    ) : (
                                        <div className="inline-flex items-center gap-2 max-w-full">
                                            <span className="font-mono truncate">{currentOrg?.slug || "—"}</span>
                                            {currentOrg?.slug ? (
                                                <CopyButton value={currentOrg.slug} ariaLabel="Copy organization slug" title="Copy organization slug" />
                                            ) : null}
                                        </div>
                                    )}
                                </TableCell>
                            </TableRow>
                            <TableRow className="h-14 border-none hover:bg-transparent">
                                <TableCell className="px-4 text-[13px] tempo-mono tempo-muted border-t border-dashed border-[var(--tempo-border)]">Organization ID</TableCell>
                                <TableCell className="px-4 font-mono tempo-muted border-t border-dashed border-[var(--tempo-border)]">
                                    {renderGeneralValue(currentOrg?.id, "font-mono tempo-muted")}
                                </TableCell>
                            </TableRow>
                        </TableBody>
                    </Table>
                </div>

                <div>
                    <div className="h-10 px-4 bg-background flex items-center border-t border-[var(--tempo-border)] rounded-t-xl">
                        <h2 className="text-[13px] tracking-wider tempo-mono tempo-muted uppercase">Plan & Billing</h2>
                    </div>
                    <Table className="table-fixed border-separate border-spacing-0 text-sm">
                        <TableHeader className="[&_tr]:border-none">
                            <TableRow className="hover:bg-transparent border-none">
                                <TableHead className="px-4 h-10 w-[260px] tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] first:rounded-tl-xl">Field</TableHead>
                                <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] last:rounded-tr-xl">Value</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody className="[&_tr]:border-none">
                            <TableRow className="h-14 border-none hover:bg-transparent">
                                <TableCell className="px-4 text-[13px] tempo-mono tempo-muted border-t border-[var(--tempo-border)] first:rounded-tl-xl">Plan</TableCell>
                                <TableCell className="px-4 uppercase border-t border-[var(--tempo-border)] last:rounded-tr-xl">
                                    {renderBillingValue(billingSnapshot?.plan, "uppercase")}
                                </TableCell>
                            </TableRow>
                            <TableRow className="h-14 border-none hover:bg-transparent">
                                <TableCell className="px-4 text-[13px] tempo-mono tempo-muted border-t border-dashed border-[var(--tempo-border)]">Period</TableCell>
                                <TableCell className="px-4 tempo-muted border-t border-dashed border-[var(--tempo-border)]">
                                    {loadingBilling ? (
                                        <Skeleton className="h-5 w-[260px]" />
                                    ) : (
                                        `${formatDateTime(billingSnapshot?.period?.start)} ~ ${formatDateTime(billingSnapshot?.period?.end)}`
                                    )}
                                </TableCell>
                            </TableRow>
                            <TableRow className="h-14 border-none hover:bg-transparent">
                                <TableCell className="px-4 text-[13px] tempo-mono tempo-muted border-t border-dashed border-[var(--tempo-border)]">Runs Usage</TableCell>
                                <TableCell className="px-4 tempo-muted border-t border-dashed border-[var(--tempo-border)]">
                                    {loadingBilling ? <Skeleton className="h-5 w-[120px]" /> : `${billingSnapshot?.quotaUsage?.runs ?? "—"}`}
                                </TableCell>
                            </TableRow>
                        </TableBody>
                    </Table>
                </div>

                <div>
                    <div className="h-10 px-4 bg-background flex items-center border-t border-[var(--tempo-border)] rounded-t-xl">
                        <h2 className="text-[13px] tracking-wider tempo-mono tempo-muted uppercase">Capabilities</h2>
                    </div>
                    <Table className="table-fixed border-separate border-spacing-0 text-sm">
                        <TableHeader className="[&_tr]:border-none">
                            <TableRow className="hover:bg-transparent border-none">
                                <TableHead className="px-4 h-10 w-[420px] tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] first:rounded-tl-xl">Capability</TableHead>
                                <TableHead className={`px-4 h-10 w-[130px] text-center tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] ${currentPlanColumnClass("free")}`}>Free</TableHead>
                                <TableHead className={`px-4 h-10 w-[130px] text-center tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] ${currentPlanColumnClass("pro")}`}>Pro</TableHead>
                                <TableHead className={`px-4 h-10 w-[130px] text-center tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] last:rounded-tr-xl ${currentPlanColumnClass("unlimited")}`}>Unlimited</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody className="[&_tr]:border-none">
                            {loadingBilling
                                ? Array.from({ length: 8 }).map((_, index) => (
                                      <TableRow key={`capability-skeleton-${index}`} className="h-14 border-none hover:bg-transparent">
                                          <TableCell
                                              className={`px-4 ${index === 0 ? "border-t border-[var(--tempo-border)] first:rounded-tl-xl" : "border-t border-dashed border-[var(--tempo-border)]"}`}
                                          >
                                              <Skeleton className="h-4 w-[320px]" />
                                          </TableCell>
                                          <TableCell
                                              className={`px-4 text-center ${index === 0 ? "border-t border-[var(--tempo-border)]" : "border-t border-dashed border-[var(--tempo-border)]"} ${currentPlanColumnClass("free")}`}
                                          >
                                              <Skeleton className="mx-auto h-4 w-[40px]" />
                                          </TableCell>
                                          <TableCell
                                              className={`px-4 text-center ${index === 0 ? "border-t border-[var(--tempo-border)]" : "border-t border-dashed border-[var(--tempo-border)]"} ${currentPlanColumnClass("pro")}`}
                                          >
                                              <Skeleton className="mx-auto h-4 w-[40px]" />
                                          </TableCell>
                                          <TableCell
                                              className={`px-4 text-center ${index === 0 ? "border-t border-[var(--tempo-border)] last:rounded-tr-xl" : "border-t border-dashed border-[var(--tempo-border)]"} ${currentPlanColumnClass("unlimited")}`}
                                          >
                                              <Skeleton className="mx-auto h-4 w-[40px]" />
                                          </TableCell>
                                      </TableRow>
                                  ))
                                : capabilityEntries.length === 0
                                  ? (
                                      <TableRow className="h-14 border-none hover:bg-transparent">
                                          <TableCell className="px-4 border-t border-[var(--tempo-border)] first:rounded-tl-xl last:rounded-tr-xl" colSpan={4}>
                                              <span className="tempo-muted">No capabilities available.</span>
                                          </TableCell>
                                      </TableRow>
                                  )
                                  : capabilityEntries.map(([key], index) => (
                                      <TableRow key={key} className="h-14 border-none hover:bg-transparent">
                                          <TableCell
                                              className={`px-4 ${index === 0 ? "border-t border-[var(--tempo-border)] first:rounded-tl-xl" : "border-t border-dashed border-[var(--tempo-border)]"}`}
                                          >
                                              {capabilityLabelMap[key] || key}
                                          </TableCell>
                                          <TableCell
                                              className={`px-4 text-center ${index === 0 ? "border-t border-[var(--tempo-border)]" : "border-t border-dashed border-[var(--tempo-border)]"} ${currentPlanColumnClass("free")}`}
                                          >
                                              {renderPlanCapabilityValue(key, "free")}
                                          </TableCell>
                                          <TableCell
                                              className={`px-4 text-center ${index === 0 ? "border-t border-[var(--tempo-border)]" : "border-t border-dashed border-[var(--tempo-border)]"} ${currentPlanColumnClass("pro")}`}
                                          >
                                              {renderPlanCapabilityValue(key, "pro")}
                                          </TableCell>
                                          <TableCell
                                              className={`px-4 text-center ${index === 0 ? "border-t border-[var(--tempo-border)] last:rounded-tr-xl" : "border-t border-dashed border-[var(--tempo-border)]"} ${currentPlanColumnClass("unlimited")}`}
                                          >
                                              {renderPlanCapabilityValue(key, "unlimited")}
                                          </TableCell>
                                      </TableRow>
                                  ))}
                        </TableBody>
                    </Table>
                </div>

                <div>
                    <div className="h-10 px-4 bg-background flex items-center border-t border-[var(--tempo-border)] rounded-t-xl">
                        <h2 className="text-[13px] tracking-wider tempo-mono tempo-muted uppercase">Organization Controls</h2>
                    </div>
                    <Table className="table-fixed border-separate border-spacing-0 text-sm">
                        <TableHeader className="[&_tr]:border-none">
                            <TableRow className="hover:bg-transparent border-none">
                                <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] first:rounded-tl-xl last:rounded-tr-xl">Control</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody className="[&_tr]:border-none">
                            <TableRow className="h-16 border-none hover:bg-transparent">
                                <TableCell className="px-4 border-t border-[var(--tempo-border)] first:rounded-tl-xl last:rounded-tr-xl">
                                    <div className="flex items-center justify-between gap-4">
                                        <div className="min-w-0">
                                            <p className="text-[14px] leading-[20px]">Spending Limit</p>
                                            <p className="text-[12px] leading-[18px] tempo-muted">Set a maximum total run amount.</p>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                            <Input
                                                value={spendingLimit}
                                                onChange={(e) => setSpendingLimit(e.target.value)}
                                                className="w-[140px] h-9 tempo-input"
                                                placeholder="Amount"
                                                disabled={!isOwner}
                                            />
                                            <Button variant="outline" className="tempo-btn cursor-pointer" disabled={!isOwner}>
                                                Save
                                            </Button>
                                        </div>
                                    </div>
                                </TableCell>
                            </TableRow>

                            <TableRow className="h-16 border-none hover:bg-transparent">
                                <TableCell className="px-4 border-t border-dashed border-[var(--tempo-border)]">
                                    <div className="flex items-center justify-between gap-4">
                                        <div className="min-w-0">
                                            <p className="text-[14px] leading-[20px]">Asset Allowlist</p>
                                            <p className="text-[12px] leading-[18px] tempo-muted">
                                                Restrict runs to approved tokens ({activeAllowlistCount} active).
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setAssetAllowlistEnabled((prev) => !prev)}
                                            disabled={!isOwner}
                                            className="h-9 min-w-[82px] px-3 rounded-md tempo-btn tempo-border text-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                        >
                                            {assetAllowlistEnabled ? "Enabled" : "Disabled"}
                                        </button>
                                        <Button
                                            variant="outline"
                                            className="tempo-btn cursor-pointer shrink-0"
                                            disabled={!isOwner}
                                            onClick={() => router.push("/settings/asset-allowlist")}
                                        >
                                            Manage
                                        </Button>
                                    </div>
                                </TableCell>
                            </TableRow>

                            <TableRow className="h-16 border-none hover:bg-transparent">
                                <TableCell className="px-4 border-t border-dashed border-[var(--tempo-border)]">
                                    <div className="flex items-center justify-between gap-4">
                                        <div className="min-w-0">
                                            <p className="text-[14px] leading-[20px]">Address Allowlist</p>
                                            <p className="text-[12px] leading-[18px] tempo-muted">Allow recipients from active payees only.</p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setAddressAllowlistEnabled((prev) => !prev)}
                                            disabled={!isOwner}
                                            className="h-9 min-w-[82px] px-3 rounded-md tempo-btn tempo-border text-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                        >
                                            {addressAllowlistEnabled ? "Enabled" : "Disabled"}
                                        </button>
                                    </div>
                                </TableCell>
                            </TableRow>

                            <TableRow className="h-16 border-none hover:bg-transparent">
                                <TableCell className="px-4 border-t border-dashed border-[var(--tempo-border)]">
                                    <div className="flex items-center justify-between gap-4">
                                        <div className="min-w-0">
                                            <p className="text-[14px] leading-[20px]">Ownership Transfer</p>
                                            <p className="text-[12px] leading-[18px] tempo-muted">Transfer owner role to another active member.</p>
                                        </div>
                                        <Button variant="outline" className="tempo-btn cursor-pointer shrink-0" disabled>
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
                                        <Button variant="outline" className="tempo-btn cursor-pointer shrink-0" disabled>
                                            Delete
                                        </Button>
                                    </div>
                                </TableCell>
                            </TableRow>
                        </TableBody>
                    </Table>
                </div>
            </div>
        </Layout>
    )
}
