"use client"

import dayjs from "dayjs"
import { Check, Minus } from "lucide-react"
import { Layout } from "@/components/layout/layout"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useBillingStore } from "@/stores/use-billing-store"
import { useOrgStore } from "@/stores/use-org-store"
import { useToastStore } from "@/stores/toast-store"
import { cn } from "@/lib/utils"

type PlanKey = "free" | "pro" | "unlimited"
type PlanCapabilityValue = boolean | number

const PLAN_CAPABILITY_BASELINE: Record<string, { free: PlanCapabilityValue; pro: PlanCapabilityValue; unlimited: PlanCapabilityValue }> = {
    "item:bulk_import": { free: false, pro: true, unlimited: true },
    "asset:custom_token": { free: false, pro: true, unlimited: true },
    "quota:max_items_per_run": { free: 32, pro: 256, unlimited: 1024 },
    "quota:max_runs_per_month": { free: 3, pro: 30, unlimited: -1 },
    "quota:max_transaction_amount": { free: 1000, pro: 10000, unlimited: -1 },
    "quota:max_run_amount": { free: 5000, pro: 50000, unlimited: -1 },
    "advanced:batch_call": { free: true, pro: true, unlimited: true },
    "advanced:custom_metadata": { free: false, pro: true, unlimited: true },
    "advanced:scheduled_tx": { free: false, pro: true, unlimited: true },
    "advanced:fee_token": { free: false, pro: false, unlimited: true },
    "advanced:fee_sponsorship": { free: false, pro: false, unlimited: true },
    "advanced:access_keys": { free: false, pro: false, unlimited: true },
    "advanced:concurrent_tx": { free: false, pro: false, unlimited: true },
    "advanced:tip1004_permit": { free: false, pro: false, unlimited: true },
    "org:member_management": { free: false, pro: true, unlimited: true },
    "workflow:maker_checker": { free: false, pro: true, unlimited: true },
    "integration:api_access": { free: false, pro: false, unlimited: true },
    "audit:export_csv": { free: true, pro: true, unlimited: true },
    "audit:immutable_logs": { free: false, pro: true, unlimited: true },
    "audit:legal_evidence_package": { free: false, pro: false, unlimited: true },
    "policy:spending_limit": { free: false, pro: true, unlimited: true },
    "policy:asset_allowlist": { free: false, pro: false, unlimited: true },
    "policy:address_allowlist": { free: false, pro: false, unlimited: true },
}

const HIDDEN_CAPABILITY_KEYS = new Set([
    "integration:api_access",
    "advanced:fee_sponsorship",
    "advanced:tip1004_permit",
])

const CAPABILITY_DISPLAY_ORDER = [
    "org:member_management",
    "workflow:maker_checker",
    "item:bulk_import",
    "asset:custom_token",
    "advanced:custom_metadata",
    "advanced:batch_call",
    "advanced:scheduled_tx",
    "advanced:concurrent_tx",
    "advanced:access_keys",
    "advanced:fee_token",
    "policy:spending_limit",
    "policy:asset_allowlist",
    "policy:address_allowlist",
    "audit:export_csv",
    "audit:immutable_logs",
    "audit:legal_evidence_package",
    "quota:max_items_per_run",
    "quota:max_runs_per_month",
    "quota:max_transaction_amount",
    "quota:max_run_amount",
] as const

const CAPABILITY_DISPLAY_RANK = new Map<string, number>(
    CAPABILITY_DISPLAY_ORDER.map((key, index) => [key, index]),
)

const CAPABILITY_LABEL_MAP: Record<string, string> = {
    "item:bulk_import": "Bulk Import",
    "asset:custom_token": "Custom Token",
    "advanced:batch_call": "Batch Calls",
    "advanced:custom_metadata": "Custom Metadata",
    "advanced:fee_token": "Fee Token",
    "advanced:fee_sponsorship": "Fee Sponsorship",
    "advanced:access_keys": "Access Keys",
    "advanced:concurrent_tx": "Concurrent Transactions",
    "advanced:scheduled_tx": "Scheduled Transactions",
    "advanced:tip1004_permit": "TIP-1004 Permit",
    "org:member_management": "Member Management",
    "workflow:maker_checker": "Maker-Checker Workflow",
    "integration:api_access": "API Access",
    "audit:export_csv": "CSV Export",
    "audit:immutable_logs": "Immutable Logs",
    "audit:legal_evidence_package": "Legal Evidence Package",
    "quota:max_items_per_run": "Max Items Per Run",
    "quota:max_runs_per_month": "Max Runs Per Month",
    "quota:max_transaction_amount": "Max Transaction Amount",
    "quota:max_run_amount": "Max Run Amount",
    "policy:spending_limit": "Spending Limit",
    "policy:asset_allowlist": "Asset Allowlist",
    "policy:address_allowlist": "Address Allowlist",
}

const COMING_SOON_CAPABILITY_KEYS = new Set<string>([
    "advanced:tip1004_permit",
    "integration:api_access",
])

function formatDateTime(value?: string | Date | null): string {
    if (!value) return "—"
    return dayjs(value).format("YYYY年M月D日 HH:mm")
}

function formatQuotaNumber(value: number) {
    return new Intl.NumberFormat("en-US").format(value)
}

export default function PlanPage() {
    const { billingSnapshot, billingLoaded } = useBillingStore()
    const { organizations, currentOrgId } = useOrgStore()
    const pushToast = useToastStore((state) => state.pushToast)

    const currentOrg = organizations.find((org) => org.id === currentOrgId)
    const isOwner = currentOrg?.role === "owner"
    const loadingOverview = Boolean(currentOrgId) && !billingLoaded
    const currentPlan = (billingSnapshot?.plan ?? "free") as PlanKey

    const capabilityEntries = billingSnapshot?.capabilities
        ? Object.entries(billingSnapshot.capabilities)
            .filter(([key]) => !HIDDEN_CAPABILITY_KEYS.has(key))
            .sort(([a], [b]) => {
                const rankA = CAPABILITY_DISPLAY_RANK.get(a) ?? Number.MAX_SAFE_INTEGER
                const rankB = CAPABILITY_DISPLAY_RANK.get(b) ?? Number.MAX_SAFE_INTEGER
                if (rankA !== rankB) return rankA - rankB
                return a.localeCompare(b)
            })
        : []

    const renderPlanCapabilityValue = (key: string, plan: PlanKey) => {
        const value = PLAN_CAPABILITY_BASELINE[key]?.[plan]
        if (value === undefined) return "—"
        if (typeof value === "boolean") {
            return (
                <span className="inline-flex h-4 w-4 items-center justify-center">
                    {value ? <Check className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5 tempo-muted" />}
                </span>
            )
        }
        if (value === -1) return <span className="tempo-mono tabular-nums">Unlimited</span>
        if (key === "quota:max_transaction_amount" || key === "quota:max_run_amount") {
            return <span className="tempo-mono tabular-nums">{formatQuotaNumber(value)}</span>
        }
        return <span className="tempo-mono tabular-nums">{String(value)}</span>
    }

    const currentPlanColumnClass = (plan: PlanKey) =>
        !loadingOverview && currentPlan === plan ? "bg-muted/30" : ""

    const handleSelectPlan = (targetPlan: PlanKey) => {
        if (!isOwner) {
            pushToast({
                tone: "error",
                title: "Owner permission required",
                description: "Only organization owner can change the plan.",
            })
            return
        }
        if (targetPlan === currentPlan) return
        pushToast({
            tone: "info",
            title: `Switch to ${targetPlan.toUpperCase()} requested`,
            description: "Plan switch workflow is not wired yet. Please contact support for now.",
        })
    }

    return (
        <Layout>
            <div>
                <div className="h-14 flex items-center justify-between px-4 bg-background">
                    <h1 className="tempo-text-card-title">Plan</h1>
                </div>

                <div>
                    <div className="h-10 px-4 bg-background flex items-center border-t border-[var(--tempo-border)] rounded-t-xl">
                        <h2 className="text-[13px] tracking-wider tempo-mono tempo-muted uppercase">Current Subscription</h2>
                    </div>
                    <Table className="table-fixed border-separate border-spacing-0 text-sm">
                        <TableBody className="[&_tr]:border-none">
                            <TableRow className="h-14 border-none hover:bg-transparent">
                                <TableCell className="px-4 text-[13px] tempo-mono tempo-muted border-t border-[var(--tempo-border)] first:rounded-tl-xl">Plan</TableCell>
                                <TableCell className="px-4 uppercase border-t border-[var(--tempo-border)]">
                                    {loadingOverview ? <Skeleton className="h-5 w-[180px]" /> : (billingSnapshot?.plan ?? "—")}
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
                                <TableCell className="px-4 text-[13px] tempo-mono tempo-muted border-t border-dashed border-[var(--tempo-border)] last:rounded-bl-xl">Plan Owner</TableCell>
                                <TableCell className="px-4 border-t border-dashed border-[var(--tempo-border)] last:rounded-br-xl">
                                    {isOwner ? "Can switch plan" : "Owner permission required"}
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
                            {loadingOverview
                                ? Array.from({ length: 8 }).map((_, index) => (
                                    <TableRow key={`capability-skeleton-${index}`} className="h-14 border-none hover:bg-transparent">
                                        <TableCell className={`px-4 ${index === 0 ? "border-t border-[var(--tempo-border)] first:rounded-tl-xl" : "border-t border-dashed border-[var(--tempo-border)]"}`}>
                                            <Skeleton className="h-4 w-[320px]" />
                                        </TableCell>
                                        <TableCell className={`px-4 text-center ${index === 0 ? "border-t border-[var(--tempo-border)]" : "border-t border-dashed border-[var(--tempo-border)]"} ${currentPlanColumnClass("free")}`}>
                                            <Skeleton className="mx-auto h-4 w-[40px]" />
                                        </TableCell>
                                        <TableCell className={`px-4 text-center ${index === 0 ? "border-t border-[var(--tempo-border)]" : "border-t border-dashed border-[var(--tempo-border)]"} ${currentPlanColumnClass("pro")}`}>
                                            <Skeleton className="mx-auto h-4 w-[40px]" />
                                        </TableCell>
                                        <TableCell className={`px-4 text-center ${index === 0 ? "border-t border-[var(--tempo-border)] last:rounded-tr-xl" : "border-t border-dashed border-[var(--tempo-border)]"} ${currentPlanColumnClass("unlimited")}`}>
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
                                            <TableCell className={`px-4 ${index === 0 ? "border-t border-[var(--tempo-border)] first:rounded-tl-xl" : "border-t border-dashed border-[var(--tempo-border)]"}`}>
                                                <div className="inline-flex items-center gap-2">
                                                    <span className={COMING_SOON_CAPABILITY_KEYS.has(key) ? "tempo-muted" : ""}>
                                                        {CAPABILITY_LABEL_MAP[key] || key}
                                                    </span>
                                                    {COMING_SOON_CAPABILITY_KEYS.has(key) ? (
                                                        <span className="px-1.5 py-0.5 text-[10px] tempo-mono uppercase tracking-wide rounded border border-[var(--tempo-border)] tempo-muted">
                                                            Coming Soon
                                                        </span>
                                                    ) : null}
                                                </div>
                                            </TableCell>
                                            <TableCell className={`px-4 text-center ${index === 0 ? "border-t border-[var(--tempo-border)]" : "border-t border-dashed border-[var(--tempo-border)]"} ${currentPlanColumnClass("free")}`}>
                                                {renderPlanCapabilityValue(key, "free")}
                                            </TableCell>
                                            <TableCell className={`px-4 text-center ${index === 0 ? "border-t border-[var(--tempo-border)]" : "border-t border-dashed border-[var(--tempo-border)]"} ${currentPlanColumnClass("pro")}`}>
                                                {renderPlanCapabilityValue(key, "pro")}
                                            </TableCell>
                                            <TableCell className={`px-4 text-center ${index === 0 ? "border-t border-[var(--tempo-border)] last:rounded-tr-xl" : "border-t border-dashed border-[var(--tempo-border)]"} ${currentPlanColumnClass("unlimited")}`}>
                                                {renderPlanCapabilityValue(key, "unlimited")}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                            <TableRow className="h-16 border-none hover:bg-transparent">
                                <TableCell className="px-4 text-[13px] tempo-mono tempo-muted border-t border-dashed border-[var(--tempo-border)] first:rounded-bl-xl">
                                    Action
                                </TableCell>
                                {(["free", "pro", "unlimited"] as const).map((plan, index) => (
                                    <TableCell
                                        key={`action-${plan}`}
                                        className={`px-4 text-center border-t border-dashed border-[var(--tempo-border)] ${currentPlanColumnClass(plan)} ${index === 2 ? "last:rounded-br-xl" : ""}`}
                                    >
                                        <Button
                                            variant="ghost"
                                            className={cn(
                                                "h-8 px-2 text-[12px] tempo-mono cursor-pointer",
                                                "hover:bg-muted/30 hover:!text-[var(--tempo-blue)]",
                                                currentPlan === plan ? "text-foreground" : "tempo-muted",
                                            )}
                                            disabled={loadingOverview || (!isOwner && currentPlan !== plan)}
                                            onClick={() => handleSelectPlan(plan)}
                                        >
                                            {currentPlan === plan ? "Current" : "Select"}
                                        </Button>
                                    </TableCell>
                                ))}
                            </TableRow>
                        </TableBody>
                    </Table>
                </div>
            </div>
        </Layout>
    )
}
