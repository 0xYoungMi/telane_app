"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Layout } from "@/components/layout/layout"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useOrgStore } from "@/stores/use-org-store"
import { useBillingStore } from "@/stores/use-billing-store"
import { CopyButton } from "@/components/common/copy-button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { DeleteOrganizationModal } from "@/components/orgs/delete-organization-modal"
import { TransferOwnershipModal } from "@/components/orgs/transfer-ownership-modal"
import dayjs from "dayjs"
import { Check, Minus } from "lucide-react"
import { useToastStore } from "@/stores/toast-store"
import { useConnection, useSendTransactionSync } from "wagmi"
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
import { createPublicClient, encodeFunctionData, http } from "viem"
import { tempoModerato } from "viem/chains"
import { Abis, Account, Addresses, WebCryptoP256 } from "viem/tempo"
import { getLatestAccessKeyByAccountAddress, saveAccessKeyPairToIndexedDb } from "@/lib/access-key-storage"

function formatDateTime(value?: string | Date | null): string {
    if (!value) return "—"
    return dayjs(value).format("YYYY年M月D日 HH:mm")
}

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

const ACCOUNT_KEYCHAIN_PRECOMPILE = "0xaaaaaaaa00000000000000000000000000000000" as const

const HIDDEN_CAPABILITY_KEYS = new Set([
    "integration:api_access",
    "advanced:fee_sponsorship",
    "advanced:tip1004_permit"
])

const CAPABILITY_DISPLAY_ORDER = [
    "item:bulk_import",
    "asset:custom_token",
    "advanced:batch_call",
    "advanced:scheduled_tx",
    "advanced:concurrent_tx",
    "advanced:access_keys",
    "advanced:fee_token",
    "advanced:custom_metadata",
    "org:member_management",
    "workflow:maker_checker",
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
    CAPABILITY_DISPLAY_ORDER.map((key, index) => [key, index])
)

export default function SettingsPage() {
    const router = useRouter()
    const { currentOrgId, organizations, refreshOrganizations } = useOrgStore()
    const { billingSnapshot, billingLoaded } = useBillingStore()
    const { address, isConnected } = useConnection()
    const sendTransactionSync = useSendTransactionSync()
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
    const [creatingAccessKey, setCreatingAccessKey] = useState(false)
    const [loadingAccessKey, setLoadingAccessKey] = useState(false)
    const [storedAccessKeyAddress, setStoredAccessKeyAddress] = useState<string | null>(null)
    const [loadingAccessKeyLimit, setLoadingAccessKeyLimit] = useState(false)
    const [accessKeyLimitDisplay, setAccessKeyLimitDisplay] = useState<string | null>(null)
    const [accessKeyLimitInput, setAccessKeyLimitInput] = useState("0")
    const [approvingAccessKeyLimit, setApprovingAccessKeyLimit] = useState(false)
    const [accessKeyReloadNonce, setAccessKeyReloadNonce] = useState(0)
    const [transferModalOpen, setTransferModalOpen] = useState(false)
    const [transferCandidates, setTransferCandidates] = useState<OrgMember[]>([])
    const [loadingTransferMembers, setLoadingTransferMembers] = useState(false)
    const [transferringOwnership, setTransferringOwnership] = useState(false)
    const [deleteModalOpen, setDeleteModalOpen] = useState(false)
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

    const capabilityLabelMap: Record<string, string> = {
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

    const currentPlan = (billingSnapshot?.plan ?? "free") as PlanKey
    const canUseSpendingLimit = currentPlan === "pro" || currentPlan === "unlimited"
    const canUseAssetAllowlist = currentPlan === "unlimited"
    const canUseAddressAllowlist = currentPlan === "unlimited"
    const canUseOwnershipTransfer = currentPlan !== "free"

    const effectiveSpendingLimitEnabled = canUseSpendingLimit && spendingLimitEnabled
    const effectiveAssetAllowlistEnabled = canUseAssetAllowlist && assetAllowlistEnabled
    const effectiveAddressAllowlistEnabled = canUseAddressAllowlist && addressAllowlistEnabled

    const formatQuotaNumber = (value: number) => new Intl.NumberFormat("en-US").format(value)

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

    useEffect(() => {
        if (!address || !isConnected) {
            setStoredAccessKeyAddress(null)
            setLoadingAccessKey(false)
            return
        }

        let active = true
        setLoadingAccessKey(true)

        getLatestAccessKeyByAccountAddress(address)
            .then((record) => {
                if (!active) return
                setStoredAccessKeyAddress(record?.accessKeyAddress ?? null)
            })
            .catch(() => {
                if (!active) return
                setStoredAccessKeyAddress(null)
            })
            .finally(() => {
                if (active) setLoadingAccessKey(false)
            })

        return () => {
            active = false
        }
    }, [address, isConnected])

    useEffect(() => {
        if (!address || !isConnected || !storedAccessKeyAddress) {
            setAccessKeyLimitDisplay(null)
            setLoadingAccessKeyLimit(false)
            return
        }

        let active = true
        setLoadingAccessKeyLimit(true)

        const client = createPublicClient({ chain: tempoModerato, transport: http() })

        Promise.all([
            client.readContract({
                address: ACCOUNT_KEYCHAIN_PRECOMPILE,
                abi: Abis.accountKeychain,
                functionName: 'getKey',
                args: [address as `0x${string}`, storedAccessKeyAddress as `0x${string}`],
            }),
            client.readContract({
                address: ACCOUNT_KEYCHAIN_PRECOMPILE,
                abi: Abis.accountKeychain,
                functionName: 'getRemainingLimit',
                args: [
                    address as `0x${string}`,
                    storedAccessKeyAddress as `0x${string}`,
                    Addresses.pathUsd,
                ],
            }),
        ])
            .then(([keyInfo, remaining]) => {

                console.log('keyInfo', keyInfo)
                console.log('remaining', remaining)

                if (!active) return

                const normalizedStored = storedAccessKeyAddress.toLowerCase()
                const parsed = Array.isArray(keyInfo)
                    ? {
                        keyId: String(keyInfo[1] ?? ''),
                        expiry: BigInt(String(keyInfo[2] ?? 0)),
                        enforceLimits: Boolean(keyInfo[3]),
                        isRevoked: Boolean(keyInfo[4]),
                    }
                    : (keyInfo as {
                        keyId?: string
                        expiry?: bigint
                        enforceLimits?: boolean
                        isRevoked?: boolean
                    })

                const onchainKeyId = (parsed.keyId ?? '').toLowerCase()
                const isZeroKey = /^0x0{40}$/.test(onchainKeyId)
                if (!onchainKeyId || isZeroKey || onchainKeyId !== normalizedStored) {
                    setAccessKeyLimitDisplay('Not Authorized')
                    setAccessKeyLimitInput('0')
                    return
                }

                if (parsed?.isRevoked) {
                    setAccessKeyLimitDisplay('Revoked')
                    setAccessKeyLimitInput('0')
                    return
                }

                const expiry = typeof parsed.expiry === 'bigint' ? parsed.expiry : BigInt(String(parsed.expiry ?? 0))
                const nowSec = BigInt(Math.floor(Date.now() / 1000))
                if (expiry > BigInt(0) && expiry <= nowSec) {
                    setAccessKeyLimitDisplay('Expired')
                    return
                }

                if (!parsed?.enforceLimits) {
                    setAccessKeyLimitDisplay('Unlimited')
                    setAccessKeyLimitInput('0')
                    return
                }

                const raw = typeof remaining === 'bigint' ? remaining : BigInt(String(remaining))
                setAccessKeyLimitDisplay(new Intl.NumberFormat('en-US').format(raw) + ' (PathUSD base unit)')
                setAccessKeyLimitInput(raw.toString())
            })
            .catch((error) => {
                if (!active) return
                console.error('failed to load access key limit', error)
                setAccessKeyLimitDisplay('—')
            })
            .finally(() => {
                if (active) setLoadingAccessKeyLimit(false)
            })

        return () => {
            active = false
        }
    }, [address, isConnected, storedAccessKeyAddress, accessKeyReloadNonce])

    const normalizeLimitInput = (value: string): string => {
        const trimmed = value.trim()
        if (trimmed.length === 0) return "0"
        if (!/^[0-9]+$/.test(trimmed)) {
            throw new Error("Limit must be a non-negative integer in minimal unit")
        }
        return trimmed
    }

    const handleCreateAccessKey = async () => {
        if (!address || !isConnected || !isOwner || creatingAccessKey || settingsLoading) return

        setCreatingAccessKey(true)
        try {
            const keyPair = await WebCryptoP256.createKeyPair()
            const accessKey = Account.fromWebCryptoP256(keyPair, { access: address })
            const result = await saveAccessKeyPairToIndexedDb(address, accessKey.accessKeyAddress, keyPair)
            setStoredAccessKeyAddress(result.accessKeyAddress)
            pushToast({
                tone: "success",
                title: "Access key created",
                description: `Saved to IndexedDB`,
            })
        } catch (error) {
            pushToast({
                tone: "error",
                title: "Failed to create access key",
                description: error instanceof Error ? error.message : "Please try again.",
            })
        } finally {
            setCreatingAccessKey(false)
        }
    }


    const handleApproveAccessKeyLimit = async () => {
        if (!address || !isConnected || !storedAccessKeyAddress || !isOwner || settingsLoading || approvingAccessKeyLimit) return
        if (!/^[0-9]+$/.test(accessKeyLimitInput.trim())) {
            pushToast({
                tone: "error",
                title: "Invalid limit",
                description: "Limit must be a non-negative integer in base unit.",
            })
            return
        }

        const normalizedLimit = accessKeyLimitInput.trim()
        const limitAmount = BigInt(normalizedLimit)
        const isAuthorize = accessKeyLimitDisplay === 'Not Authorized'

        const expirySeconds = BigInt(Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60)

        const data = encodeFunctionData({
            abi: Abis.accountKeychain,
            functionName: isAuthorize ? 'authorizeKey' : 'updateSpendingLimit',
            args: isAuthorize
                ? [
                    storedAccessKeyAddress as `0x${string}`,
                    1,
                    expirySeconds,
                    true,
                    [{ token: Addresses.pathUsd, amount: limitAmount }],
                ]
                : [
                    storedAccessKeyAddress as `0x${string}`,
                    Addresses.pathUsd,
                    limitAmount,
                ],
        })

        setApprovingAccessKeyLimit(true)
        try {
            await sendTransactionSync.mutateAsync({
                calls: [{
                    to: ACCOUNT_KEYCHAIN_PRECOMPILE,
                    data,
                }],
            })
            pushToast({
                tone: "success",
                title: isAuthorize ? "Access key authorized" : "Spending limit updated",
                description: "Onchain transaction submitted.",
            })
            setAccessKeyReloadNonce((v) => v + 1)
        } catch (error) {
            pushToast({
                tone: "error",
                title: isAuthorize ? "Authorize failed" : "Update limit failed",
                description: error instanceof Error ? error.message : "Please try again.",
            })
        } finally {
            setApprovingAccessKeyLimit(false)
        }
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

    const renderCapabilityValue = (value: unknown, key?: string) => {
        if (typeof value === "boolean") {
            return (
                <span className="inline-flex h-4 w-4 items-center justify-center">
                    {value ? <Check className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5 tempo-muted" />}
                </span>
            )
        }
        if (typeof value === "number") {
            if (value === -1) return <span className="tempo-mono tabular-nums">Unlimited</span>
            if (key === "quota:max_transaction_amount" || key === "quota:max_run_amount") {
                return <span className="tempo-mono tabular-nums">{formatQuotaNumber(value)}</span>
            }
            return <span className="tempo-mono tabular-nums">{String(value)}</span>
        }
        return "—"
    }

    const renderPlanCapabilityValue = (key: string, plan: PlanKey) => {
        const value = PLAN_CAPABILITY_BASELINE[key]?.[plan]
        if (value === undefined) return "—"
        return renderCapabilityValue(value, key)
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

    const isCurrentPlanColumn = (plan: PlanKey) => !loadingOverview && plan === currentPlan
    const currentPlanColumnClass = (plan: PlanKey) =>
        isCurrentPlanColumn(plan) ? "bg-muted/30 border-x border-[var(--tempo-border)]" : ""

    return (
        <Layout>
            <div>
                <div className="h-14 flex items-center justify-between px-4 bg-background">
                    <h1 className="tempo-text-card-title">Settings</h1>
                </div>

                <div>
                    <div className="h-10 px-4 bg-background flex items-center border-t border-[var(--tempo-border)] rounded-t-xl">
                        <h2 className="text-[13px] tracking-wider tempo-mono tempo-muted uppercase">General & Plan</h2>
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
                                                <div className="inline-flex items-center gap-2">
                                                    <span className={COMING_SOON_CAPABILITY_KEYS.has(key) ? "tempo-muted" : ""}>
                                                        {capabilityLabelMap[key] || key}
                                                    </span>
                                                    {COMING_SOON_CAPABILITY_KEYS.has(key) ? (
                                                        <span className="px-1.5 py-0.5 text-[10px] tempo-mono uppercase tracking-wide rounded border border-[var(--tempo-border)] tempo-muted">
                                                            Coming Soon
                                                        </span>
                                                    ) : null}
                                                </div>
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
                                            <p className="text-[14px] leading-[20px]">Access Key</p>
                                            <p className="text-[12px] leading-[18px] tempo-muted">Create and store a local access key pair in IndexedDB.</p>
                                        </div>
                                        {loadingAccessKey ? (
                                            <span className="text-[12px] leading-[18px] tempo-muted tempo-mono">Loading...</span>
                                        ) : storedAccessKeyAddress ? (
                                            <div className="flex items-center gap-2">
                                                <span className="text-[12px] leading-[18px] tempo-mono">{storedAccessKeyAddress}</span>
                                                <CopyButton value={storedAccessKeyAddress} />
                                            </div>
                                        ) : (
                                            <Button
                                                variant="ghost"
                                                className="h-8 px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 hover:!text-[var(--tempo-blue)] cursor-pointer shrink-0"
                                                disabled={!isOwner || !address || !isConnected || settingsLoading || creatingAccessKey}
                                                onClick={() => void handleCreateAccessKey()}
                                            >
                                                {creatingAccessKey ? "Creating..." : "Create Key"}
                                            </Button>
                                        )}
                                    </div>
                                </TableCell>
                            </TableRow>

                            {storedAccessKeyAddress ? (
                                <TableRow className="h-16 border-none hover:bg-transparent">
                                    <TableCell className="px-4 border-t border-dashed border-[var(--tempo-border)]">
                                        <div className="flex items-center justify-between gap-4">
                                            <div className="min-w-0">
                                                <p className="text-[13px] leading-[18px] tempo-mono tempo-muted pl-4">Limit</p>
                                                <p className="text-[12px] leading-[18px] tempo-muted pl-4">Set spending limit for this access key (PathUSD base unit).</p>
                                            </div>
                                            <div className="inline-flex items-center gap-2 shrink-0 ml-auto">
                                                <span className="text-[12px] leading-[18px] tempo-mono tempo-muted">
                                                    {loadingAccessKeyLimit ? 'Loading...' : (accessKeyLimitDisplay ?? '—')}
                                                </span>
                                                <Input
                                                    value={accessKeyLimitInput}
                                                    onChange={(e) => {
                                                        const next = e.target.value.trim()
                                                        if (/^[0-9]*$/.test(next)) {
                                                            setAccessKeyLimitInput(next)
                                                        }
                                                    }}
                                                    className="w-[180px] h-9 tempo-input tempo-mono tabular-nums"
                                                    placeholder="0"
                                                    disabled={!isOwner || !address || !isConnected || settingsLoading || loadingAccessKeyLimit || approvingAccessKeyLimit || accessKeyLimitDisplay === 'Revoked' || accessKeyLimitDisplay === 'Expired'}
                                                />
                                                <Button
                                                    variant="ghost"
                                                    className="h-8 px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 hover:!text-[var(--tempo-blue)] cursor-pointer shrink-0"
                                                    disabled={!isOwner || !address || !isConnected || settingsLoading || loadingAccessKeyLimit || approvingAccessKeyLimit || accessKeyLimitDisplay === 'Revoked' || accessKeyLimitDisplay === 'Expired'}
                                                    onClick={() => void handleApproveAccessKeyLimit()}
                                                >
                                                    {approvingAccessKeyLimit ? 'Approving...' : 'Approve'}
                                                </Button>
                                            </div>
                                        </div>
                                    </TableCell>
                                </TableRow>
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
                                            className="tempo-btn cursor-pointer shrink-0"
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
                                            className="tempo-btn cursor-pointer shrink-0 border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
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
        </Layout>
    )
}
