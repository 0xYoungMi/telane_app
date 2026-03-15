"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { Layout } from "@/components/layout/layout"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ExecuteWizardModal } from "@/components/execute/execute-wizard-modal"
import { ExecuteResumeModal } from "@/components/execute/execute-resume-modal"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
    getRun,
    listItems,
    fetchAllItems,
    createItem,
    patchItems,
    updateItem,
    deleteItem,
    cancelExecute,
    retryTimeout,
    cloneRun,
    deleteRun,
    updateRun,
    cancelRunReady,
    clearDraftItems,
    PayrollRunStatus,
    markRunReady,
} from "@/lib/api/runs"
import type {
    Run,
    Item,
    RunTimelineNode,
} from "@/lib/api/runs"
import { useAuth } from "@/components/auth/auth-provider"
import { useOrgStore } from "@/stores/use-org-store"
import { useBillingStore } from "@/stores/use-billing-store"
import { useToastStore } from "@/stores/toast-store"
import { useSupportedTokensStore } from "@/stores/use-supported-tokens-store"
import { ImportModal } from "@/components/items/import-modal"
import { ClearItemsModal } from "@/components/items/clear-items-modal"
import { RemoveSelectedItemsModal } from "@/components/items/remove-selected-items-modal"
import { AddRunItemModal, type NewRunItemInput } from "@/components/items/add-run-item-modal"
import { EditRunItemModal, type EditRunItemInput } from "@/components/items/edit-run-item-modal"
import { RemoveRunItemModal } from "@/components/items/remove-run-item-modal"
import { PaginationSimple } from "@/components/ui/pagination-simple"
import { RefreshCw, Download, ChevronsUpDown } from "lucide-react"
import { CopyButton } from "@/components/common/copy-button"
import { Address, formatUnits, getAddress } from "viem"
import { useConnection } from "wagmi"
import { chainLabelById } from "@/constants/chains"
import { ExportRunStatementModal } from "@/components/runs/export-run-statement-modal"
import { DeleteRunModal } from "@/components/runs/delete-run-modal"
import { UpdateRunModal } from "@/components/runs/update-run-modal"
import { TxSequenceDetailsModal } from "@/components/runs/tx-sequence-details-modal"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
export default function RunDetailPage() {
    const router = useRouter()
    const params = useParams()
    const runId = params.runId as string
    const { currentOrgId, organizations } = useOrgStore()
    const { billingSnapshot, billingLoaded } = useBillingStore()
    const { supportedTokens } = useSupportedTokensStore()
    const pushToast = useToastStore((state) => state.pushToast)
    const { address, isConnected } = useConnection()

    const activeOrgIdRef = useRef<string | undefined>(undefined)
    useAuth()
    const [run, setRun] = useState<Run | null>(null)
    const [items, setItems] = useState<Item[]>([])
    const [loading, setLoading] = useState(true)
    const [isItemsLoading, setIsItemsLoading] = useState(false)


    // Import modal state
    const [isImportModalOpen, setIsImportModalOpen] = useState(false)
    const [isClearItemsDialogOpen, setIsClearItemsDialogOpen] = useState(false)
    const [isRemoveSelectedDialogOpen, setIsRemoveSelectedDialogOpen] = useState(false)
    const [isClearingItems, setIsClearingItems] = useState(false)
    const [isClearingSelected, setIsClearingSelected] = useState(false)
    const [isSelectMode, setIsSelectMode] = useState(false)
    const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(new Set())
    const [isExecuteWizardOpen, setIsExecuteWizardOpen] = useState(false)
    const [isResumeModalOpen, setIsResumeModalOpen] = useState(false)
    const [isCancelingExecution, setIsCancelingExecution] = useState(false)
    const [isRestartingTimeout, setIsRestartingTimeout] = useState(false)
    const [isCloningRun, setIsCloningRun] = useState(false)
    // const [pendingTxHash, setPendingTxHash] = useState<string | null>(null)
    const [isRefreshing, setIsRefreshing] = useState(false)
    const [isExecutionRefreshing, setIsExecutionRefreshing] = useState(false)
    const [isMarkingReady, setIsMarkingReady] = useState(false)
    const [isCancelingReady, setIsCancelingReady] = useState(false)
    const [isExportModalOpen, setIsExportModalOpen] = useState(false)
    const [isTxSequenceDetailsOpen, setIsTxSequenceDetailsOpen] = useState(false)
    const [isUpdateRunModalOpen, setIsUpdateRunModalOpen] = useState(false)
    const [isUpdatingRun, setIsUpdatingRun] = useState(false)
    const [updateRunError, setUpdateRunError] = useState<string | null>(null)
    const [isDeleteRunModalOpen, setIsDeleteRunModalOpen] = useState(false)
    const [isDeletingRun, setIsDeletingRun] = useState(false)
    const [deleteRunError, setDeleteRunError] = useState<string | null>(null)
    const refreshCooldownRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const itemsRequestIdRef = useRef(0)
    const previousItemsFilterRef = useRef<"blocked" | undefined>(undefined)
    const selectAllCheckboxRef = useRef<HTMLInputElement | null>(null)

    const [isAddItemModalOpen, setIsAddItemModalOpen] = useState(false)
    const [isSubmittingAdd, setIsSubmittingAdd] = useState(false)
    const [editingItem, setEditingItem] = useState<Item | null>(null)
    const [isEditItemModalOpen, setIsEditItemModalOpen] = useState(false)
    const [isSubmittingEdit, setIsSubmittingEdit] = useState(false)
    const [removingItem, setRemovingItem] = useState<Item | null>(null)
    const [isRemoveItemModalOpen, setIsRemoveItemModalOpen] = useState(false)
    const [removingItemId, setRemovingItemId] = useState<string | null>(null)

    const formatAddressShort = (value?: string | null) => {
        if (!value) return "-"
        try {
            const checksum = getAddress(value as Address)
            return `${checksum.slice(0, 6)}...${checksum.slice(-4)}`
        } catch {
            return value
        }
    }

    const formatAddressFull = (value?: string | null) => {
        if (!value) return "-"
        try {
            return getAddress(value as Address)
        } catch {
            return value
        }
    }
    const formatOptionalTimestamp = (seconds?: number) => {
        if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) {
            return "—"
        }
        return new Intl.DateTimeFormat(undefined, {
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
        }).format(new Date(seconds * 1000))
    }

    const getItemStatusTooltip = (status: Item["status"]) => {
        if (status === "settled") return "This item is settled and no longer editable."
        return "This item is in draft and can still be edited."
    }

    // Pagination State
    const ITEMS_PER_PAGE = 25
    const [viewModePage, setViewModePage] = useState(1)
    const [viewModeHasMore, setViewModeHasMore] = useState(false)
    const [itemsTotalCount, setItemsTotalCount] = useState<number | undefined>(undefined)
    const [itemsBlockedCount, setItemsBlockedCount] = useState(0)
    const [showBlockedOnly, setShowBlockedOnly] = useState(false)
    const itemWhitelistFilter = showBlockedOnly ? "blocked" as const : undefined

    // const isPageLocked = isExecuting || isCancelingExecution || executionActionPending
    const isItemsLocked = run?.status !== PayrollRunStatus.DRAFT
    const shouldShowRefresh = run?.status !== PayrollRunStatus.SETTLED
    const shouldUseRunAndItemsRefresh = run?.status === PayrollRunStatus.SUBMITTED
        || run?.status === PayrollRunStatus.PARTIAL_FAILED
        || run?.status === PayrollRunStatus.FAILED
        || run?.status === PayrollRunStatus.SETTLED
    const timelineNodes = run?.timelineNodes ?? []
    const hasEverSubmitted = timelineNodes.some((node) => (
        node.status === PayrollRunStatus.SUBMITTED || node.toStatus === PayrollRunStatus.SUBMITTED
    ))
    const hasAnyChainTx = (run?.transactionSnapshots ?? []).some((snapshot) => (
        snapshot.txHash !== null || snapshot.status !== null
    ))
    const canResumeRecoverableFailed = (() => {
        if (run?.status !== PayrollRunStatus.FAILED) {
            return false
        }

        const snapshots = run.transactionSnapshots ?? []
        if (snapshots.length === 0) {
            return false
        }

        const latestStatusBySequence = new Map<number, typeof snapshots[number]["status"]>()
        for (const snapshot of snapshots) {
            latestStatusBySequence.set(snapshot.txSequence, snapshot.status)
        }

        const expectedAllTxCount = typeof run.allTxCount === "number" && run.allTxCount > 0
            ? run.allTxCount
            : null
        if (expectedAllTxCount !== null && latestStatusBySequence.size !== expectedAllTxCount) {
            return false
        }

        for (const status of latestStatusBySequence.values()) {
            if (status !== "failed") {
                return false
            }
        }

        return true
    })()
    const hasTimeoutRetryLog = run?.hasTimeoutRetry === true
    const runFailureReason = (() => {
        const metadata = (run?.metadata ?? {}) as Record<string, unknown>
        const failedNode = [...timelineNodes]
            .reverse()
            .find((node) => node.status === PayrollRunStatus.FAILED || node.toStatus === PayrollRunStatus.FAILED)
        const candidates: unknown[] = [
            (run as (Run & { failureReason?: unknown }) | null)?.failureReason,
            metadata.failureReason,
            metadata.executionFailureReason,
            metadata.executeFailureReason,
            failedNode?.failureReason,
        ]
        const matched = candidates.find((value) => typeof value === 'string' && value.length > 0)
        return typeof matched === 'string' ? matched : null
    })()
    const isExecutionInProgress = isExecuteWizardOpen || isResumeModalOpen
    const isItemMutating = isSubmittingAdd || isSubmittingEdit || removingItemId !== null || isClearingSelected
    const executionWalletAddress = ((run?.walletAddress as Address | null) ?? (isConnected && address ? (address as Address) : null))

    const canOpenWizard = (run?.itemCount ?? items.length) > 0
        && !isImportModalOpen
        && !isClearItemsDialogOpen
        && !isClearingItems
        && !isAddItemModalOpen
        && !isEditItemModalOpen
        && !isRemoveItemModalOpen
        && !isItemMutating
        && !isExecutionInProgress
    const currentOrgRole = (organizations ?? []).find((org) => org.id === currentOrgId)?.role
    const canDraftRun = currentOrgRole === 'owner' || currentOrgRole === 'member'
    const canExecuteRun = currentOrgRole === 'owner' || currentOrgRole === 'executor'
    const hasDraftItems = (run?.itemCount ?? items.length) > 0
    const shouldShowMarkReady = run?.status === PayrollRunStatus.DRAFT
        && canDraftRun
    const canMarkReady = shouldShowMarkReady
        && hasDraftItems
        && !isImportModalOpen
        && !isClearItemsDialogOpen
        && !isClearingItems
        && !isAddItemModalOpen
        && !isEditItemModalOpen
        && !isRemoveItemModalOpen
        && !isItemMutating
        && !isExecutionInProgress
    const canCancelReady = run?.status === PayrollRunStatus.READY
        && canExecuteRun
        && !isExecutionInProgress
        && !isImportModalOpen
        && !isClearItemsDialogOpen
        && !isClearingItems
        && !isAddItemModalOpen
        && !isEditItemModalOpen
        && !isRemoveItemModalOpen
        && !isItemMutating
    const canExecute = run?.status === PayrollRunStatus.READY && canExecuteRun
    const selectedItemsOnPageCount = items.reduce((count, item) => (
        selectedItemIds.has(item.id) ? count + 1 : count
    ), 0)
    const isAllItemsOnPageSelected = items.length > 0 && selectedItemsOnPageCount === items.length
    const isSomeItemsOnPageSelected = selectedItemsOnPageCount > 0 && !isAllItemsOnPageSelected
    const isRunWalletMismatch = Boolean(
        run?.walletAddress
        && address
        && run.walletAddress.toLowerCase() !== address.toLowerCase(),
    )
    const canResume = (
        run?.status === PayrollRunStatus.EXECUTING
        || run?.status === PayrollRunStatus.SUBMITTED
        || run?.status === PayrollRunStatus.PARTIAL_FAILED
    ) && canExecuteRun
    const canClone = run?.status === PayrollRunStatus.FAILED
        && canResumeRecoverableFailed
        && canExecuteRun
    const canRestart = run?.status === PayrollRunStatus.FAILED
        && runFailureReason === 'executing_timeout'
        && !hasAnyChainTx
        && !hasTimeoutRetryLog
        && canExecuteRun
    const canCancel = run?.status === PayrollRunStatus.EXECUTING && !hasEverSubmitted && canExecuteRun
    const runExecutionMetadata = (run?.metadata ?? {}) as {
        scheduled?: { enabled?: boolean; validAfter?: number; validBefore?: number }
        concurrent?: { enabled?: boolean }
        accessKey?: { enabled?: boolean }
    }
    const shouldShowExecutionOptionsOverview = run != null && [
        PayrollRunStatus.EXECUTING,
        PayrollRunStatus.SUBMITTED,
        PayrollRunStatus.PARTIAL_FAILED,
        PayrollRunStatus.FAILED,
        PayrollRunStatus.SETTLED,
    ].includes(run.status)
    const shouldShowExport = run != null && [
        PayrollRunStatus.SETTLED,
        PayrollRunStatus.FAILED,
    ].includes(run.status)
    const isScheduledEnabled = runExecutionMetadata.scheduled?.enabled === true
    const scheduledValidAfter = runExecutionMetadata.scheduled?.validAfter
    const isValidScheduledValidAfter = typeof scheduledValidAfter === "number" && Number.isFinite(scheduledValidAfter)
    const nowUnix = Math.floor(Date.now() / 1000)
    const shouldDisplayScheduling = run?.status === PayrollRunStatus.EXECUTING
        && isScheduledEnabled
        && isValidScheduledValidAfter
        && nowUnix < scheduledValidAfter
    const isConcurrentEnabled = runExecutionMetadata.concurrent?.enabled === true
    const isAccessKeyEnabled = runExecutionMetadata.accessKey?.enabled === true
    const isCustomFeeTokenEnabled = Boolean(
        run?.feeTokenAddress
        && run?.tokenAddress
        && run.feeTokenAddress.toLowerCase() !== run.tokenAddress.toLowerCase(),
    )
    const txSequenceCount = run?.transactionSnapshots?.length ?? 0
    const canOpenTxSequenceDetails = run != null
        && txSequenceCount > 0
        && [
            PayrollRunStatus.EXECUTING,
            PayrollRunStatus.SUBMITTED,
            PayrollRunStatus.PARTIAL_FAILED,
            PayrollRunStatus.FAILED,
            PayrollRunStatus.SETTLED,
        ].includes(run.status)
    const confirmedChainTxCount = (run?.transactionSnapshots ?? []).filter(
        (snapshot) => snapshot.status === "confirmed",
    ).length
    const effectiveFeeTokenAddress = (run?.feeTokenAddress ?? run?.tokenAddress ?? null)?.toLowerCase() ?? null
    const feeTokenSymbol = useMemo(() => {
        if (!run || !effectiveFeeTokenAddress) {
            return "—"
        }
        const matched = supportedTokens.find(
            (token) => token.chainId === run.chainId && token.address.toLowerCase() === effectiveFeeTokenAddress,
        )
        if (matched?.symbol) {
            return matched.symbol
        }
        if (run.tokenAddress?.toLowerCase() === effectiveFeeTokenAddress) {
            return run.tokenSymbol
        }
        return formatAddressShort(effectiveFeeTokenAddress)
    }, [effectiveFeeTokenAddress, run, supportedTokens])
    const maxItemsPerRun = billingSnapshot?.capabilities?.["quota:max_items_per_run"]
    const maxItemsPerRunText = typeof maxItemsPerRun === "number" && maxItemsPerRun >= 0
        ? maxItemsPerRun.toLocaleString()
        : "Unlimited"
    const maxRunsPerMonth = billingSnapshot?.capabilities?.["quota:max_runs_per_month"]
    const usedRunsThisPeriod = billingSnapshot?.quotaUsage?.runs
    const isRunsQuotaReached =
        billingLoaded
        && typeof maxRunsPerMonth === "number"
        && typeof usedRunsThisPeriod === "number"
        && maxRunsPerMonth >= 0
        && usedRunsThisPeriod >= maxRunsPerMonth
    const runsQuotaHint = isRunsQuotaReached
        ? `Monthly run execution limit reached (${usedRunsThisPeriod}/${maxRunsPerMonth}).`
        : ""
    const canUseAccessKeyCapability = Boolean(billingSnapshot?.capabilities?.["advanced:access_keys"])
    const canUseConcurrentTxCapability = Boolean(billingSnapshot?.capabilities?.["advanced:concurrent_tx"])
    const canUseScheduledTxCapability = Boolean(billingSnapshot?.capabilities?.["advanced:scheduled_tx"])
    const canUseCustomFeeTokenCapability = Boolean(billingSnapshot?.capabilities?.["advanced:fee_token"])
    const isFreePlan = billingSnapshot?.plan === 'free'
    const validateItemForm = (input: {
        payeeAddress: string
        amount: string
        reference: string
        note: string
    }): string | null => {
        const address = input.payeeAddress.trim()
        if (!address) return "Recipient address is required"
        if (!/^0x[a-fA-F0-9]{40}$/.test(address)) return "Invalid EVM recipient address"

        const amount = input.amount.trim()
        if (!amount) return "Amount is required"
        if (!/^[0-9]+(\.[0-9]+)?$/.test(amount)) return "Amount must be a positive number"
        if (Number(amount) <= 0) return "Amount must be greater than 0"
        if (typeof run?.tokenDecimals === "number") {
            const decimalPart = amount.split(".")[1] ?? ""
            if (decimalPart.length > run.tokenDecimals) {
                return `Amount precision exceeds token decimals (${run.tokenDecimals})`
            }
        }

        if (input.reference.length > 120) return "Reference must be at most 120 characters"
        if (input.note.length > 200) return "Note must be at most 200 characters"

        return null
    }

    const getItemMutationErrorMessage = (error: unknown, fallback: string): string => {
        if (error instanceof Error && error.message.trim()) {
            return error.message
        }
        return fallback
    }

    const formatAmountForTable = (rawAmount?: string): string => {
        if (!rawAmount) return "0"
        const normalized = formatUnits(BigInt(rawAmount), run?.tokenDecimals ?? 0)
        const numeric = Number(normalized)
        if (!Number.isFinite(numeric)) {
            return normalized
        }
        if (numeric >= 1_000_000) {
            const inMillions = numeric / 1_000_000
            return `${inMillions.toFixed(2).replace(/\.?0+$/, "")}M`
        }
        return numeric.toLocaleString(undefined, {
            minimumFractionDigits: 0,
            maximumFractionDigits: 2,
        })
    }

    const resetItemInlineState = useCallback(() => {
        setIsAddItemModalOpen(false)
        setIsSubmittingAdd(false)
        setEditingItem(null)
        setIsEditItemModalOpen(false)
        setIsSubmittingEdit(false)
        setRemovingItem(null)
        setIsRemoveItemModalOpen(false)
        setRemovingItemId(null)
    }, [])

    const nextItemsRequestId = useCallback(() => {
        itemsRequestIdRef.current += 1
        return itemsRequestIdRef.current
    }, [])

    const isLatestItemsRequest = useCallback((requestId: number) => {
        return itemsRequestIdRef.current === requestId
    }, [])

    useEffect(() => {
        if (activeOrgIdRef.current !== undefined && activeOrgIdRef.current !== currentOrgId) {
            router.replace("/runs")
            return
        }
        activeOrgIdRef.current = currentOrgId
    }, [currentOrgId, router])

    useEffect(() => {
        if (!canDraftRun || isItemsLocked) {
            resetItemInlineState()
        }
    }, [canDraftRun, isItemsLocked, resetItemInlineState])

    useEffect(() => {
        resetItemInlineState()
    }, [runId, currentOrgId, resetItemInlineState])

    // 数据加载
    useEffect(() => {
        setViewModePage(1)
        previousItemsFilterRef.current = undefined
    }, [runId, currentOrgId])

    useEffect(() => {
        setViewModePage(1)
        setIsSelectMode(false)
        setSelectedItemIds(new Set())
        resetItemInlineState()
    }, [showBlockedOnly, resetItemInlineState])

    // Load run and items data
    useEffect(() => {
        if (!runId || !currentOrgId) {
            setLoading(false)
            return
        }

        const requestId = nextItemsRequestId()
        setLoading(true)

        const loadData = async () => {
            try {
                const [runData, itemsData] = await Promise.all([
                    getRun(runId),
                    listItems(runId, { limit: ITEMS_PER_PAGE, offset: 0, whitelistStatus: previousItemsFilterRef.current }),
                ])
                if (!isLatestItemsRequest(requestId)) return

                setRun(runData)
                setItems(itemsData.items)
                setViewModeHasMore(itemsData.hasMore)
                setItemsTotalCount(itemsData.totalCount)
                setItemsBlockedCount(itemsData.blockedCount)
            } catch (error) {
                if (!isLatestItemsRequest(requestId)) return
                console.error('Failed to load run detail:', error)
                setRun(null)
                setItems([])
                setItemsTotalCount(undefined)
                setItemsBlockedCount(0)
            } finally {
                if (!isLatestItemsRequest(requestId)) return
                setLoading(false)
            }
        }

        loadData()
    }, [ITEMS_PER_PAGE, currentOrgId, isLatestItemsRequest, nextItemsRequestId, runId])

    useEffect(() => {
        if (!runId || !currentOrgId || loading) return
        if (previousItemsFilterRef.current === itemWhitelistFilter) return
        previousItemsFilterRef.current = itemWhitelistFilter

        const requestId = nextItemsRequestId()
        setIsItemsLoading(true)

        const loadFilteredItems = async () => {
            try {
                const itemsData = await listItems(runId, {
                    limit: ITEMS_PER_PAGE,
                    offset: 0,
                    whitelistStatus: itemWhitelistFilter,
                })
                if (!isLatestItemsRequest(requestId)) return

                setItems(itemsData.items)
                setViewModeHasMore(itemsData.hasMore)
                setItemsTotalCount(itemsData.totalCount)
                setItemsBlockedCount(itemsData.blockedCount)
                setViewModePage(1)
            } catch (error) {
                if (!isLatestItemsRequest(requestId)) return
                console.error('Failed to filter items:', error)
            } finally {
                if (!isLatestItemsRequest(requestId)) return
                setIsItemsLoading(false)
            }
        }

        loadFilteredItems()
    }, [ITEMS_PER_PAGE, currentOrgId, isLatestItemsRequest, itemWhitelistFilter, loading, nextItemsRequestId, runId])

    useEffect(() => {
        if (!runId) return
        if (itemsTotalCount === undefined) return

        const totalPages = Math.max(1, Math.ceil(itemsTotalCount / ITEMS_PER_PAGE))
        if (viewModePage <= totalPages) return

        const nextPage = totalPages
        const offset = (nextPage - 1) * ITEMS_PER_PAGE

        const requestId = nextItemsRequestId()
        setIsItemsLoading(true)
        listItems(runId, { limit: ITEMS_PER_PAGE, offset, whitelistStatus: itemWhitelistFilter })
            .then((itemsData) => {
                if (!isLatestItemsRequest(requestId)) return
                setItems(itemsData.items)
                setViewModeHasMore(itemsData.hasMore)
                setItemsTotalCount(itemsData.totalCount)
                setItemsBlockedCount(itemsData.blockedCount)
                setViewModePage(nextPage)
            })
            .catch((error) => {
                if (!isLatestItemsRequest(requestId)) return
                console.error('Failed to change page:', error)
            })
            .finally(() => {
                if (!isLatestItemsRequest(requestId)) return
                setIsItemsLoading(false)
            })
    }, [ITEMS_PER_PAGE, isLatestItemsRequest, itemWhitelistFilter, itemsTotalCount, nextItemsRequestId, runId, viewModePage])

    const handleOpenExecuteWizard = async () => {
        if (!canExecute) return
        if (isRunsQuotaReached) return
        setIsExecuteWizardOpen(true)
    }

    const handleOpenResumeModal = async () => {
        if (!canResume) return
        setIsResumeModalOpen(true)
    }

    const handleCloneRun = useCallback(async () => {
        if (!canClone || isRunsQuotaReached || !canDraftRun) return
        if (isCloningRun) return
        setIsCloningRun(true)
        try {
            const nextRun = await cloneRun(runId)
            if (!nextRun?.id) {
                throw new Error("Clone API returned an invalid run id")
            }
            pushToast({
                tone: "success",
                title: "Run cloned",
                description: `Created draft run ${nextRun.id.slice(0, 8)}...`,
            })
            router.push(`/runs/${nextRun.id}`)
        } catch (error) {
            const description = error instanceof Error && error.message.trim()
                ? error.message
                : "Please retry."
            pushToast({
                tone: "error",
                title: "Failed to clone run",
                description,
            })
        } finally {
            setIsCloningRun(false)
        }
    }, [
        canClone,
        canDraftRun,
        isCloningRun,
        isRunsQuotaReached,
        pushToast,
        router,
        runId,
    ])

    const handleDeleteRun = useCallback(async () => {
        if (isDeletingRun) return
        setDeleteRunError(null)
        setIsDeletingRun(true)
        try {
            await deleteRun(runId)
            setIsDeleteRunModalOpen(false)
            pushToast({
                tone: "success",
                title: "Run deleted",
                description: "Draft run removed successfully.",
            })
            router.push("/runs")
        } catch (error) {
            setDeleteRunError(error instanceof Error ? error.message : "Failed to delete run. Please retry.")
        } finally {
            setIsDeletingRun(false)
        }
    }, [isDeletingRun, pushToast, router, runId])

    const handleUpdateRun = useCallback(async (payload: { period?: string; purpose?: Run["purpose"] }) => {
        if (isUpdatingRun) return
        setUpdateRunError(null)
        setIsUpdatingRun(true)
        try {
            const nextRun = await updateRun(runId, payload)
            setRun(nextRun)
            setIsUpdateRunModalOpen(false)
            pushToast({
                tone: "success",
                title: "Run updated",
                description: "Run updated.",
            })
        } catch (error) {
            setUpdateRunError(error instanceof Error ? error.message : "Failed to update run. Please retry.")
        } finally {
            setIsUpdatingRun(false)
        }
    }, [isUpdatingRun, pushToast, runId])

    const handleViewModePageChange = useCallback(async (newPage: number) => {
        if (!runId) return
        const requestId = nextItemsRequestId()
        setIsItemsLoading(true)
        try {
            const offset = (newPage - 1) * ITEMS_PER_PAGE
            const itemsData = await listItems(runId, { limit: ITEMS_PER_PAGE, offset, whitelistStatus: itemWhitelistFilter })
            if (!isLatestItemsRequest(requestId)) return
            setItems(itemsData.items)
            setViewModeHasMore(itemsData.hasMore)
            setItemsTotalCount(itemsData.totalCount)
            setItemsBlockedCount(itemsData.blockedCount)
            setViewModePage(newPage)
        } catch (error) {
            if (!isLatestItemsRequest(requestId)) return
            console.error('Failed to change page:', error)
        } finally {
            if (!isLatestItemsRequest(requestId)) return
            setIsItemsLoading(false)
        }
    }, [ITEMS_PER_PAGE, isLatestItemsRequest, itemWhitelistFilter, nextItemsRequestId, runId])

    const refreshRunAndItemsByPage = useCallback(async (page: number) => {
        if (!runId) throw new Error("Run context is missing")

        const requestId = nextItemsRequestId()
        const safePage = Math.max(1, page)
        const offset = (safePage - 1) * ITEMS_PER_PAGE

        setIsItemsLoading(true)
        try {
            const [runData, itemsData] = await Promise.all([
                getRun(runId),
                listItems(runId, { limit: ITEMS_PER_PAGE, offset, whitelistStatus: itemWhitelistFilter }),
            ])
            if (!isLatestItemsRequest(requestId)) return

            if (safePage > 1 && itemsData.items.length === 0) {
                const fallbackPage = safePage - 1
                const fallbackOffset = (fallbackPage - 1) * ITEMS_PER_PAGE
                const fallbackItemsData = await listItems(runId, { limit: ITEMS_PER_PAGE, offset: fallbackOffset, whitelistStatus: itemWhitelistFilter })
                if (!isLatestItemsRequest(requestId)) return
                setRun(runData)
                setItems(fallbackItemsData.items)
                setViewModeHasMore(fallbackItemsData.hasMore)
                setItemsTotalCount(fallbackItemsData.totalCount)
                setItemsBlockedCount(fallbackItemsData.blockedCount)
                setViewModePage(fallbackPage)
                return
            }

            setRun(runData)
            setItems(itemsData.items)
            setViewModeHasMore(itemsData.hasMore)
            setItemsTotalCount(itemsData.totalCount)
            setItemsBlockedCount(itemsData.blockedCount)
            setViewModePage(safePage)
        } catch (error) {
            if (!isLatestItemsRequest(requestId)) return
            console.error('Failed to refresh run/items:', error)
            throw error
        } finally {
            if (!isLatestItemsRequest(requestId)) return
            setIsItemsLoading(false)
        }
    }, [ITEMS_PER_PAGE, isLatestItemsRequest, itemWhitelistFilter, nextItemsRequestId, runId])

    const refreshRunData = useCallback(async () => {
        if (!runId) return

        const requestId = nextItemsRequestId()
        try {
            // Refresh run info and items (keeping current page)
            const offset = (viewModePage - 1) * ITEMS_PER_PAGE
            const [runData, itemsData] = await Promise.all([
                getRun(runId),
                listItems(runId, { limit: ITEMS_PER_PAGE, offset, whitelistStatus: itemWhitelistFilter }),
            ])
            if (!isLatestItemsRequest(requestId)) return
            setRun(runData)
            setItems(itemsData.items)
            setViewModeHasMore(itemsData.hasMore)
            setItemsTotalCount(itemsData.totalCount)
            setItemsBlockedCount(itemsData.blockedCount)
        } catch (error) {
            if (!isLatestItemsRequest(requestId)) return
            console.error('Failed to refresh run data:', error)
        }
    }, [ITEMS_PER_PAGE, isLatestItemsRequest, itemWhitelistFilter, nextItemsRequestId, runId, viewModePage])

    const refreshRunExecutionData = useCallback(async () => {
        if (!runId) return

        setIsExecutionRefreshing(true)
        try {
            const runData = await getRun(runId)
            setRun(runData)
        } catch (error) {
            console.error('Failed to refresh execution data:', error)
        } finally {
            setIsExecutionRefreshing(false)
        }
    }, [runId])

    const patchRun = useCallback((nextRun: Run) => {
        setRun((current) => {
            if (!current) {
                return nextRun
            }

            const currentUpdatedAt = Date.parse(current.updatedAt ?? "")
            const nextUpdatedAt = Date.parse(nextRun.updatedAt ?? "")
            if (!Number.isFinite(currentUpdatedAt) || !Number.isFinite(nextUpdatedAt)) {
                return nextRun
            }

            return nextUpdatedAt >= currentUpdatedAt ? nextRun : current
        })
    }, [])

    const handleMarkReady = async () => {
        if (!runId || isMarkingReady) return

        setIsMarkingReady(true)
        try {
            const updatedRun = await markRunReady(runId)
            setRun(updatedRun)
        } catch (error) {
            console.error('Failed to mark run ready:', error)
        } finally {
            setIsMarkingReady(false)
        }
    }

    const handleCancelReady = async () => {
        if (!runId || isCancelingReady || !canCancelReady) return

        setIsCancelingReady(true)
        try {
            const updatedRun = await cancelRunReady(runId)
            setRun(updatedRun)
        } catch (error) {
            console.error('Failed to cancel ready:', error)
            pushToast({
                tone: "error",
                title: "Failed to cancel ready",
                description: getItemMutationErrorMessage(error, "Please retry."),
            })
        } finally {
            setIsCancelingReady(false)
        }
    }

    const handleRefresh = useCallback(async () => {
        if (isRefreshing) return

        setIsRefreshing(true)
        try {
            if (shouldUseRunAndItemsRefresh) {
                await refreshRunData()
            } else {
                await refreshRunExecutionData()
            }
        } finally {
            if (refreshCooldownRef.current) {
                clearTimeout(refreshCooldownRef.current)
            }
            refreshCooldownRef.current = setTimeout(() => {
                setIsRefreshing(false)
            }, 1200)
        }
    }, [isRefreshing, refreshRunData, refreshRunExecutionData, shouldUseRunAndItemsRefresh])

    useEffect(() => {
        return () => {
            if (refreshCooldownRef.current) {
                clearTimeout(refreshCooldownRef.current)
            }
        }
    }, [])

    // Handle import success
    const handleImportSuccess = async () => {
        resetItemInlineState()
        await refreshRunData()
    }

    const handleOpenAddItemModal = () => {
        if (!canDraftRun || isItemsLocked || isExecutionInProgress || isItemMutating || isRemoveItemModalOpen) return
        setIsAddItemModalOpen(true)
        setEditingItem(null)
        setIsEditItemModalOpen(false)
        setRemovingItem(null)
        setIsRemoveItemModalOpen(false)
    }

    const handleCloseAddItemModal = () => {
        setIsAddItemModalOpen(false)
    }

    const handleSubmitAddItem = async (payload: NewRunItemInput) => {
        if (!canDraftRun || isItemsLocked) {
            throw new Error("Items can only be added while the run is draft.")
        }
        if (!runId) {
            throw new Error("Run context is missing. Please refresh and retry.")
        }

        setIsSubmittingAdd(true)
        try {
            await createItem(runId, {
                payeeAddress: payload.payeeAddress.trim(),
                amount: payload.amount.trim(),
                reference: payload.reference.trim(),
                note: payload.note?.trim() || undefined,
            })
            await refreshRunAndItemsByPage(1)
            setIsAddItemModalOpen(false)
            pushToast({
                tone: "success",
                title: "Item added",
                description: "Recipient has been added to this run.",
            })
        } catch (error) {
            console.error("Failed to add item:", error)
            throw new Error(getItemMutationErrorMessage(error, "Failed to add item"))
        } finally {
            setIsSubmittingAdd(false)
        }
    }

    const handleStartEditItem = (item: Item) => {
        if (!canDraftRun || isItemsLocked || isExecutionInProgress || isItemMutating) return
        setEditingItem(item)
        setIsEditItemModalOpen(true)
        setIsAddItemModalOpen(false)
        setRemovingItem(null)
        setIsRemoveItemModalOpen(false)
    }

    const handleCloseEditItemModal = () => {
        if (isSubmittingEdit) return
        setEditingItem(null)
        setIsEditItemModalOpen(false)
    }

    const handleSubmitEditItem = async (itemId: string, payload: EditRunItemInput) => {
        if (!canDraftRun || isItemsLocked || !runId) return

        setIsSubmittingEdit(true)
        try {
            await updateItem(runId, itemId, {
                payeeAddress: payload.payeeAddress.trim(),
                amount: payload.amount.trim(),
                reference: payload.reference.trim(),
                note: payload.note?.trim() ?? "",
            })
            await refreshRunAndItemsByPage(viewModePage)
            setEditingItem(null)
            setIsEditItemModalOpen(false)
            pushToast({
                tone: "success",
                title: "Item updated",
                description: "Recipient entry updated successfully.",
            })
        } catch (error) {
            console.error("Failed to update item:", error)
            throw new Error(getItemMutationErrorMessage(error, "Failed to update item"))
        } finally {
            setIsSubmittingEdit(false)
        }
    }

    const handleStartRemoveItem = (item: Item) => {
        if (!canDraftRun || isItemsLocked || isExecutionInProgress || isItemMutating) return
        setRemovingItem(item)
        setIsRemoveItemModalOpen(true)
        setIsAddItemModalOpen(false)
        setEditingItem(null)
        setIsEditItemModalOpen(false)
    }

    const handleCloseRemoveItemModal = () => {
        if (removingItemId !== null) return
        setRemovingItem(null)
        setIsRemoveItemModalOpen(false)
    }

    const handleRemoveItem = async (itemId: string) => {
        if (!canDraftRun || isItemsLocked || !runId) return

        setRemovingItemId(itemId)
        try {
            await deleteItem(runId, itemId)
            const nextRemainingCount = Math.max(0, (itemsTotalCount ?? run?.itemCount ?? items.length) - 1)
            const nextTotalPages = Math.max(1, Math.ceil(nextRemainingCount / ITEMS_PER_PAGE))
            const targetPage = Math.min(viewModePage, nextTotalPages)
            await refreshRunAndItemsByPage(targetPage)
            setRemovingItem(null)
            setIsRemoveItemModalOpen(false)
            if (editingItem?.id === itemId) {
                setEditingItem(null)
                setIsEditItemModalOpen(false)
            }
            pushToast({
                tone: "success",
                title: "Item removed",
                description: "Recipient entry removed from this run.",
            })
        } catch (error) {
            console.error("Failed to remove item:", error)
            pushToast({
                tone: "error",
                title: "Failed to remove item",
                description: "Please retry.",
            })
            throw new Error(getItemMutationErrorMessage(error, "Failed to remove item"))
        } finally {
            setRemovingItemId(null)
        }
    }

    const handleClearItems = async () => {
        if (!canDraftRun) return
        if (isItemsLocked) return
        setIsClearingItems(true)
        try {
            await clearDraftItems(runId)
            await refreshRunData()
            setIsClearItemsDialogOpen(false)
        } catch (error) {
            console.error("Failed to clear items:", error)
        } finally {
            setIsClearingItems(false)
        }
    }

    const handleClearSelected = async () => {
        if (!canDraftRun || isItemsLocked || !runId) return
        const ids = Array.from(selectedItemIds)
        if (ids.length === 0) return

        setIsClearingSelected(true)
        try {
            await patchItems(runId, { delete: ids })
            setSelectedItemIds(new Set())
            setIsSelectMode(false)
            setIsRemoveSelectedDialogOpen(false)
            await refreshRunAndItemsByPage(viewModePage)
            pushToast({
                tone: "success",
                title: "Items removed",
                description: `${ids.length} selected item${ids.length > 1 ? "s" : ""} removed.`,
            })
        } catch (error) {
            console.error("Failed to remove selected items:", error)
            pushToast({
                tone: "error",
                title: "Failed to remove selected items",
                description: getItemMutationErrorMessage(error, "Please retry."),
            })
        } finally {
            setIsClearingSelected(false)
        }
    }

    const handleCancelExecution = async () => {
        if (!runId) return
        if (!canExecuteRun) return

        setIsCancelingExecution(true)
        try {
            const updatedRun = await cancelExecute(runId)
            setRun(updatedRun)
        } catch (error) {
            console.error('Failed to cancel execution:', error)
        } finally {
            setIsCancelingExecution(false)
        }
    }

    useEffect(() => {
        if (!canDraftRun || isItemsLocked) {
            setIsSelectMode(false)
            setSelectedItemIds(new Set())
        }
    }, [canDraftRun, isItemsLocked])

    useEffect(() => {
        if (!isSelectMode) return
        const validIds = new Set(items.map((item) => item.id))
        setSelectedItemIds((previous) => {
            const next = new Set<string>()
            previous.forEach((id) => {
                if (validIds.has(id)) {
                    next.add(id)
                }
            })
            return next
        })
    }, [isSelectMode, items])

    useEffect(() => {
        if (!selectAllCheckboxRef.current) return
        selectAllCheckboxRef.current.indeterminate = isSelectMode && isSomeItemsOnPageSelected
    }, [isSelectMode, isSomeItemsOnPageSelected])

    const handleRestartTimeout = async () => {
        if (!runId || !canRestart || isRestartingTimeout) return

        setIsRestartingTimeout(true)
        try {
            const updatedRun = await retryTimeout(runId)
            setRun(updatedRun)
            pushToast({
                tone: "success",
                title: "Run restarted",
                description: "Execution timeout has been reset to ready.",
            })
        } catch (error) {
            console.error('Failed to restart timed-out run:', error)
            pushToast({
                tone: "error",
                title: "Restart failed",
                description: getItemMutationErrorMessage(error, "Please retry."),
            })
        } finally {
            setIsRestartingTimeout(false)
        }
    }

    // Pagination Component
    const renderPagination = () => {
        const totalPages = itemsTotalCount !== undefined
            ? Math.max(1, Math.ceil(itemsTotalCount / ITEMS_PER_PAGE))
            : undefined

        if (totalPages !== undefined) {
            if (totalPages <= 1) return null
        } else {
            if (viewModePage === 1 && !viewModeHasMore) return null
        }

        return (
            <PaginationSimple
                currentPage={viewModePage}
                totalPages={totalPages}
                hasNext={totalPages !== undefined ? viewModePage < totalPages : viewModeHasMore}
                hasPrev={viewModePage > 1}
                onPageChange={handleViewModePageChange}
                isLoading={isItemsLoading}
                rightContent={itemsTotalCount !== undefined ? (
                    <>
                        <span className="text-foreground/90">{itemsTotalCount.toLocaleString()}</span>
                        <span className="tempo-muted ml-1">{showBlockedOnly ? "blocked" : "recipients"}</span>
                    </>
                ) : undefined}
            />
        )
    }

    // 边界条件：未准备好
    if (!runId || !currentOrgId || loading) {
        return (
            <Layout>
                <div className="pt-6 px-4">
                    {/* Header & Actions Skeleton */}
                    <div className="flex flex-col gap-6 mb-6">
                        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                            <div className="space-y-1">
                                <Skeleton className="h-6 w-32" />
                                <Skeleton className="h-4 w-48" />
                            </div>
                            <div className="flex items-center gap-3">
                                <Skeleton className="h-9 w-24" />
                                <Skeleton className="h-9 w-24" />
                            </div>
                        </div>
                    </div>

                    {/* Flat Grid Layout Skeleton */}
                    <div className="grid grid-cols-1 md:grid-cols-5 gap-8 -mx-4 py-4 px-4 tempo-t-border rounded-t-xl">
                        {[...Array(4)].map((_, i) => (
                            <div key={i} className="space-y-5">
                                <Skeleton className="h-4 w-20" />
                                <div className="space-y-4">
                                    {[...Array(3)].map((_, j) => (
                                        <div key={j}>
                                            <Skeleton className="h-3 w-16 mb-2" />
                                            <Skeleton className="h-4 w-24" />
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Timeline Skeleton */}
                    <div className="-mx-4 py-4 px-4 tempo-t-border rounded-t-xl">
                        <Skeleton className="h-4 w-20" />
                        <div className="relative mx-4 mt-8 min-h-[88px]">
                            <div className="flex justify-between">
                                {[...Array(5)].map((_, i) => (
                                    <div key={i} className="flex flex-col items-center w-[120px]">
                                        <Skeleton className="h-3 w-3 rounded-full" />
                                        <Skeleton className="mt-3 h-4 w-16" />
                                        <Skeleton className="mt-1 h-4 w-24" />
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>

                    {/* Items Skeleton */}
                    <div className="space-y-4 -mx-4 py-4 px-4 tempo-t-border rounded-t-xl">
                        <div className="flex justify-between items-center">
                            <div className="space-y-1">
                                <Skeleton className="h-4 w-16" />
                                <Skeleton className="h-3 w-64" />
                                <Skeleton className="h-3 w-56" />
                            </div>
                            <div className="flex gap-2">
                                <Skeleton className="h-8 w-28" />
                                <Skeleton className="h-8 w-24" />
                                <Skeleton className="h-8 w-24" />
                            </div>
                        </div>
                        <div className="-mx-4">
                            <Table className="border-separate border-spacing-0">
                                <TableHeader className="[&_tr]:border-none">
                                    <TableRow className="hover:bg-transparent border-none">
                                        <TableHead className="w-[1%] h-10 tracking-wider text-[13px] tempo-muted tempo-mono whitespace-nowrap bg-background pl-4 border-t border-b border-[var(--tempo-border)] first:rounded-tl-xl">Recipient Address</TableHead>
                                        <TableHead className="w-[112px] h-10 tracking-wider text-right text-[13px] tempo-muted tempo-mono whitespace-nowrap bg-background border-t border-b border-[var(--tempo-border)]">Amount</TableHead>
                                        <TableHead className="w-[180px] h-10 tracking-wider text-[13px] tempo-muted tempo-mono whitespace-nowrap bg-background border-t border-b border-[var(--tempo-border)]">Reference</TableHead>
                                        <TableHead className="h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-b border-[var(--tempo-border)]">Note</TableHead>
                                        <TableHead className="w-[130px] h-10 pr-4 tracking-wider text-right text-[13px] tempo-muted tempo-mono bg-background border-t border-b border-[var(--tempo-border)] last:rounded-tr-xl">Actions</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {[...Array(25)].map((_, i) => (
                                        <TableRow key={i} className="h-12 hover:bg-transparent">
                                            <TableCell className="w-[1%] pl-4 border-b border-[var(--tempo-border)]">
                                                <Skeleton className="h-3 w-[320px]" />
                                            </TableCell>
                                            <TableCell className="w-[112px] border-b border-[var(--tempo-border)] tempo-divider-dashed">
                                                <div className="flex justify-end">
                                                    <Skeleton className="h-3 w-20" />
                                                </div>
                                            </TableCell>
                                            <TableCell className="w-[180px] border-b border-[var(--tempo-border)] tempo-divider-dashed">
                                                <Skeleton className="h-3 w-24" />
                                            </TableCell>
                                            <TableCell className="border-b border-[var(--tempo-border)]">
                                                <Skeleton className="h-3 w-32" />
                                            </TableCell>
                                            <TableCell className="w-[130px] pr-4 border-b border-[var(--tempo-border)]">
                                                <div className="flex justify-end">
                                                    <Skeleton className="h-3 w-20" />
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    </div>
                </div>
            </Layout>
        )
    }

    if (!run) {
        return (
            <Layout>
                <div className="p-8 text-sm text-muted-foreground">
                    Run not found
                </div>
            </Layout>
        )
    }

    return (
        <Layout>
            <div className="pt-4 px-4">
                {/* Header & Actions */}
                <div className="flex flex-col mb-4">
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                        <div className="space-y-1">
                            <div className="flex items-center gap-1.5">
                                <h1 className="tempo-text-card-title">Run Detail</h1>
                                {run.status === PayrollRunStatus.DRAFT && canDraftRun && (
                                    <div className="flex items-center gap-1">
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={() => {
                                                setUpdateRunError(null)
                                                setIsUpdateRunModalOpen(true)
                                            }}
                                            title="Update period and purpose"
                                            className="h-6 px-2 text-[10px] font-medium leading-none cursor-pointer"
                                        >
                                            Update
                                        </Button>
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={() => {
                                                setDeleteRunError(null)
                                                setIsDeleteRunModalOpen(true)
                                            }}
                                            title="Delete (coming soon)"
                                            className="h-6 px-2 text-[10px] font-medium leading-none border-destructive/40 text-destructive/80 hover:text-destructive/90 hover:bg-destructive/5 hover:border-destructive/60 cursor-pointer"
                                        >
                                            Delete
                                        </Button>
                                    </div>
                                )}
                            </div>
                            <div className="flex items-center gap-2 text-[13px] text-muted-foreground font-mono">
                                <span>{run.id}</span>
                                <CopyButton
                                    value={run.id}
                                    className="h-4 w-4 -ml-1"
                                    iconClassName="h-2.5 w-2.5"
                                    title="Copy run id"
                                    ariaLabel="Copy run id"
                                />
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2">
                            {/* Secondary Actions */}
                            <div className="flex items-center gap-2">
                                {shouldShowRefresh && (
                                    <div className="flex items-center gap-2">
                                        <Button
                                            variant="outline"
                                            size="icon"
                                            onClick={handleRefresh}
                                            disabled={isRefreshing}
                                            className="h-9 w-9 tempo-btn-secondary cursor-pointer"
                                            title="Refresh status"
                                        >
                                            <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                                        </Button>
                                    </div>
                                )}
                                {shouldShowExport && (
                                    <Button
                                        variant="default"
                                        onClick={() => setIsExportModalOpen(true)}
                                        title="Export run statement PDF"
                                        className="tempo-btn-primary cursor-pointer"
                                    >
                                        <Download className="h-4 w-4 mr-2" />
                                        Export
                                    </Button>
                                )}
                            </div>

                            {/* Primary Actions */}
                            <div className="flex items-center gap-2">
                                {shouldShowMarkReady && (
                                    <Button
                                        variant="default"
                                        onClick={handleMarkReady}
                                        disabled={isMarkingReady || !canMarkReady}
                                        title={!hasDraftItems
                                            ? "Add at least one item to mark ready"
                                            : !canMarkReady
                                                ? "Resolve pending changes to mark ready"
                                                : "Finalize items and mark run ready"}
                                        className="tempo-btn-primary cursor-pointer"
                                    >
                                        {isMarkingReady ? (
                                            "Marking ready..."
                                        ) : (
                                            "Ready"
                                        )}
                                    </Button>
                                )}

                                {canExecute && (
                                    <>
                                        {canCancelReady && (
                                            <Button
                                                variant="outline"
                                                onClick={handleCancelReady}
                                                disabled={isCancelingReady}
                                                title="Revert run from ready to draft"
                                                className="tempo-btn-secondary cursor-pointer"
                                            >
                                                {isCancelingReady ? "Canceling..." : "Cancel"}
                                            </Button>
                                        )}
                                        <Button
                                            variant="default"
                                            onClick={() => {
                                                void handleOpenExecuteWizard()
                                            }}
                                            disabled={
                                                !canOpenWizard
                                                || isExecutionInProgress
                                                || isRunsQuotaReached
                                                || !isConnected
                                                || !address
                                                || isRunWalletMismatch
                                            }
                                            title={
                                                isRunsQuotaReached
                                                    ? runsQuotaHint
                                                    : !isConnected || !address
                                                        ? "Connect the run wallet to execute"
                                                        : isRunWalletMismatch
                                                            ? "Switch to the run wallet before starting execution"
                                                    : !canOpenWizard
                                                        ? "Add items and save changes to execute"
                                                        : "Start payroll execution"
                                            }
                                            className="tempo-btn-primary cursor-pointer"
                                        >
                                            {isExecutionInProgress ? (
                                                "Executing..."
                                            ) : (
                                                "Execute"
                                            )}
                                        </Button>
                                    </>
                                )}

                                {canCancel && (
                                    <Button
                                        variant="outline"
                                        onClick={handleCancelExecution}
                                        disabled={isCancelingExecution}
                                        title="Stop the current execution process"
                                        className="tempo-btn-secondary cursor-pointer"
                                    >
                                        {isCancelingExecution ? "Stopping..." : "Stop"}
                                    </Button>
                                )}
                                {canResume && (
                                    <>
                                        <Button
                                            variant="default"
                                            onClick={() => {
                                                void handleOpenResumeModal()
                                            }}
                                            disabled={!canOpenWizard}
                                            title={!canOpenWizard ? "Resolve pending states to continue" : "Resume execution"}
                                            className="tempo-btn-primary cursor-pointer"
                                        >
                                            {"Resume"}
                                        </Button>
                                    </>
                                )}
                                {canRestart && (
                                    <Button
                                        variant="default"
                                        onClick={handleRestartTimeout}
                                        disabled={isRestartingTimeout}
                                        title="Reset timeout failure and move run back to ready"
                                        className="tempo-btn-primary cursor-pointer"
                                    >
                                        {isRestartingTimeout ? (
                                            "Restarting..."
                                        ) : (
                                            "Restart"
                                        )}
                                    </Button>
                                )}
                                {canClone && (
                                    <Button
                                        variant="default"
                                        onClick={handleCloneRun}
                                        disabled={isCloningRun || isRunsQuotaReached || !canDraftRun}
                                        title={
                                            isRunsQuotaReached
                                                ? runsQuotaHint
                                                : !canDraftRun
                                                    ? "You do not have permission to clone this run"
                                                    : "Clone this failed run"
                                        }
                                        className="tempo-btn-primary cursor-pointer"
                                    >
                                        {isCloningRun ? "Cloning..." : "Clone"}
                                    </Button>
                                )}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Flat Grid Layout - De-containerized */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-8 -mx-4 pt-4 pb-2 px-4 tempo-t-border rounded-t-xl">
                    {/* Col 1: Core */}
                    <div className="space-y-5">
                        <h3 className="text-[13px] font-semibold text-foreground tempo-mono select-none">Overview</h3>
                        <div className="space-y-3">
                            <div className="min-h-[52px]">
                                <div className="text-[11px] tempo-muted uppercase tracking-wider mb-1">Period</div>
                                <div className="text-[13px] font-medium">{run.period}</div>
                            </div>
                            <div className="min-h-[52px]">
                                <div className="text-[11px] tempo-muted uppercase tracking-wider mb-1">Purpose</div>
                                <div className="text-[13px] font-medium uppercase">{run.purpose}</div>
                            </div>
                            <div className="min-h-[52px]">
                                <div className="text-[11px] tempo-muted uppercase tracking-wider mb-1">Organization</div>
                                <div className="text-[13px] font-medium">{organizations?.find(org => org.id === run.orgId)?.name || '—'}</div>
                            </div>
                        </div>
                    </div>

                    {/* Col 2: Financials */}
                    <div className="space-y-5">
                        <h3 className="text-[13px] font-semibold text-foreground tempo-mono select-none">Financials</h3>
                        <div className="space-y-3">
                            <div className="min-h-[52px]">
                                <div className="text-[11px] tempo-muted uppercase tracking-wider mb-1">Amount</div>
                                <div className="text-2xl font-medium tempo-numeric tracking-tight flex items-baseline gap-1.5 text-foreground/90">
                                    {run.totalAmount ? formatUnits(BigInt(run.totalAmount), run.tokenDecimals) : '0'}
                                    <span className="text-[13px] tempo-muted font-normal">{run.tokenSymbol}</span>
                                </div>
                            </div>
                            <div className="min-h-[52px]">
                                <div className="text-[11px] tempo-muted uppercase tracking-wider mb-1">Recipients</div>
                                <div className="text-[13px] font-medium">{run.itemCount}</div>
                            </div>
                            <div className="min-h-[52px]">
                                <div className="text-[11px] tempo-muted uppercase tracking-wider mb-1">Tx Sequences</div>
                                <div className="flex items-center gap-2">
                                    <div className="text-[13px] font-medium">{txSequenceCount}</div>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => setIsTxSequenceDetailsOpen(true)}
                                        disabled={!canOpenTxSequenceDetails}
                                        className="h-6 px-2 tempo-btn-secondary text-[10px] font-medium leading-none cursor-pointer"
                                    >
                                        Details
                                    </Button>
                                </div>
                            </div>
                            <div className="min-h-[52px]">
                                <div className="text-[11px] tempo-muted uppercase tracking-wider mb-1">On-chain Confirmations</div>
                                <div className="text-[13px] font-medium">{confirmedChainTxCount}</div>
                            </div>
                        </div>
                    </div>

                    {/* Col 3: Payment + Progress */}
                    <div className="space-y-5">
                        <h3 className="text-[13px] font-semibold text-foreground tempo-mono select-none">Payment & Assets</h3>
                        <div className="space-y-3">
                            <div className="min-h-[52px]">
                                <div className="text-[11px] tempo-muted uppercase tracking-wider mb-1">Chain</div>
                                <div className="text-[13px] font-medium">{chainLabelById[run.chainId] ?? `Chain ${run.chainId}`}</div>
                            </div>
                            <div className="min-h-[52px]">
                                <div className="text-[11px] tempo-muted uppercase tracking-wider mb-1">Token</div>
                                <div className="flex items-center gap-2">
                                    <span className="text-[13px] font-medium">{run.tokenSymbol}</span>
                                    <CopyButton
                                        value={run.tokenAddress}
                                        className="h-4 w-4 -ml-1"
                                        iconClassName="h-2.5 w-2.5"
                                        title="Copy token address"
                                        ariaLabel="Copy token address"
                                    />
                                </div>
                            </div>
                            <div className="min-h-[52px]">
                                <div className="text-[11px] tempo-muted uppercase tracking-wider mb-1">Fee Token</div>
                                <div className="flex items-center gap-2">
                                    <span className="text-[13px] font-medium">
                                        {feeTokenSymbol}
                                    </span>
                                    <CopyButton
                                        value={(run.feeTokenAddress ?? run.tokenAddress) ?? ""}
                                        className="h-4 w-4 -ml-1"
                                        iconClassName="h-2.5 w-2.5"
                                        title="Copy fee token address"
                                        ariaLabel="Copy fee token address"
                                        disabled={!run.feeTokenAddress && !run.tokenAddress}
                                    />
                                </div>
                            </div>
                            <div className="min-h-[52px]">
                                <div className="text-[11px] tempo-muted uppercase tracking-wider mb-1">Wallet</div>
                                <div className="flex items-center gap-2">
                                    <span className="text-[13px] font-mono tempo-muted">
                                        {formatAddressShort(run.walletAddress)}
                                    </span>
                                    <CopyButton
                                        value={run.walletAddress ?? ""}
                                        className="h-4 w-4 -ml-1"
                                        iconClassName="h-2.5 w-2.5"
                                        title="Copy wallet address"
                                        ariaLabel="Copy wallet address"
                                        disabled={!run.walletAddress}
                                    />
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Col 4: Status */}
                    <div className="space-y-5">
                        <h3 className="text-[13px] font-semibold text-foreground tempo-mono select-none">Status</h3>
                        <div className="space-y-4">
                            <div>
                                {isExecutionRefreshing ? (
                                    <div className="space-y-2">
                                        <Skeleton className="h-8 w-36" />
                                        <Skeleton className="h-4 w-20" />
                                    </div>
                                ) : (
                                    <>
                                        <div className="text-2xl font-bold uppercase tracking-tight italic tempo-mono">
                                            {shouldDisplayScheduling ? "SCHEDULING" : run.status}
                                        </div>
                                        <div className="flex items-center gap-2 mt-2">
                                            <div className={`w-2 h-2 rounded-full ${isRefreshing ? 'bg-yellow-400' : 'bg-green-500 animate-pulse'}`} />
                                            <span className="text-[11px] tempo-muted font-medium uppercase tracking-wider">
                                                {isRefreshing ? 'Syncing' : 'Live'}
                                            </span>
                                        </div>
                                        {shouldShowExecutionOptionsOverview ? (
                                            <div className="mt-4">
                                                <div className="flex flex-wrap gap-2">
                                                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-medium uppercase tracking-[0.06em] ${isScheduledEnabled ? 'border-foreground/70 text-foreground' : 'border-muted-foreground/30 text-muted-foreground'}`}>
                                                        Scheduled
                                                    </span>
                                                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-medium uppercase tracking-[0.06em] ${isConcurrentEnabled ? 'border-foreground/70 text-foreground' : 'border-muted-foreground/30 text-muted-foreground'}`}>
                                                        Concurrent
                                                    </span>
                                                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-medium uppercase tracking-[0.06em] ${isAccessKeyEnabled ? 'border-foreground/70 text-foreground' : 'border-muted-foreground/30 text-muted-foreground'}`}>
                                                        Access Key
                                                    </span>
                                                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-medium uppercase tracking-[0.06em] ${isCustomFeeTokenEnabled ? 'border-foreground/70 text-foreground' : 'border-muted-foreground/30 text-muted-foreground'}`}>
                                                        Custom Fee Token
                                                    </span>
                                                </div>
                                                {isScheduledEnabled ? (
                                                    <div className="mt-2 space-y-1">
                                                        <div className="text-[10px] tempo-muted">
                                                            Execute After: {formatOptionalTimestamp(runExecutionMetadata.scheduled?.validAfter)}
                                                        </div>
                                                        <div className="text-[10px] tempo-muted">
                                                            Expire At: {formatOptionalTimestamp(runExecutionMetadata.scheduled?.validBefore)}
                                                        </div>
                                                        {shouldDisplayScheduling ? (
                                                            <div className="text-[10px] tempo-muted mt-3">
                                                                In exports, this phase is shown as Executing.
                                                            </div>
                                                        ) : null}
                                                    </div>
                                                ) : null}
                                            </div>
                                        ) : null}
                                    </>
                                )}
                            </div>

                            {/* Lifecycle Alerts - Simplified styling */}
                            {/* {(run.status === PayrollRunStatus.SUBMITTED || canReexecute || canReinspect) && (
                                <div className="text-xs tempo-muted bg-muted/30 p-3 rounded border border-border/40">
                                    {run.status === PayrollRunStatus.SUBMITTED && (
                                        <p><span className="font-semibold text-primary">SUBMITTED</span>: Pending finality.</p>
                                    )}
                                    {canReexecute && (
                                        <p><span className="font-semibold text-destructive">INCOMPLETE</span>: Execution interrupted.</p>
                                    )}
                                    {canReinspect && (
                                        <p><span className="font-semibold text-destructive">REINSPECT</span>: Settlement failed.</p>
                                    )}
                                </div>
                            )} */}
                        </div>
                    </div>
                </div>

                {/* Timeline */}
                <div className="-mx-4 py-4 px-4 tempo-t-border rounded-t-xl">
                    <div className="flex items-center justify-between gap-3">
                        <h2 className="text-[13px] font-semibold text-foreground tempo-mono">Timeline</h2>
                        {(() => {
                            if (run.status === PayrollRunStatus.PARTIAL_FAILED) {
                                return (
                                    <span className="inline-flex items-center rounded-full border border-destructive/40 px-2 py-0.5 text-[11px] font-medium text-destructive tempo-mono">
                                        <span className="mr-1.5 h-1.5 w-1.5 rounded-full bg-destructive" aria-hidden="true" />
                                        Partial Failed
                                    </span>
                                )
                            }
                            if (run.status === PayrollRunStatus.FAILED) {
                                const isTimeoutFailure = runFailureReason === 'executing_timeout'
                                return (
                                    <span className="inline-flex items-center rounded-full border border-destructive/40 px-2 py-0.5 text-[11px] font-medium text-destructive tempo-mono">
                                        <span className="mr-1.5 h-1.5 w-1.5 rounded-full bg-destructive" aria-hidden="true" />
                                        {isTimeoutFailure ? 'Timeout' : 'Failed'}
                                    </span>
                                )
                            }
                            return null
                        })()}
                    </div>
                    {(() => {
                        const steps = [
                            PayrollRunStatus.DRAFT,
                            PayrollRunStatus.READY,
                            PayrollRunStatus.EXECUTING,
                            PayrollRunStatus.SUBMITTED,
                            PayrollRunStatus.SETTLED
                        ]
                        const labels: Partial<Record<PayrollRunStatus, string>> = {
                            [PayrollRunStatus.DRAFT]: 'Draft',
                            [PayrollRunStatus.READY]: 'Ready',
                            [PayrollRunStatus.EXECUTING]: shouldDisplayScheduling ? 'Scheduling' : 'Executing',
                            [PayrollRunStatus.SUBMITTED]: 'Submitted',
                            [PayrollRunStatus.SETTLED]: 'Settled',
                        }

                        const orderedTimelineNodes = [...(run.timelineNodes ?? [])]
                            .filter((node) => Boolean(node.at))
                            .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime())

                        const statusSet = new Set(steps)
                        const statusEvents: Array<{ status: PayrollRunStatus; at: string }> = []

                        orderedTimelineNodes.forEach((node: RunTimelineNode) => {
                            if (statusSet.has(node.status)) {
                                statusEvents.push({ status: node.status, at: node.at })
                            }
                        })

                        const timelineAnchorStatus: PayrollRunStatus = (() => {
                            if (run.status === PayrollRunStatus.SETTLED) return PayrollRunStatus.SETTLED
                            if (run.status === PayrollRunStatus.SUBMITTED) return PayrollRunStatus.SUBMITTED
                            if (run.status === PayrollRunStatus.PARTIAL_FAILED) return PayrollRunStatus.SUBMITTED
                            if (run.status === PayrollRunStatus.FAILED) {
                                return runFailureReason === 'executing_timeout'
                                    ? PayrollRunStatus.EXECUTING
                                    : PayrollRunStatus.SUBMITTED
                            }
                            if (run.status === PayrollRunStatus.EXECUTING) return PayrollRunStatus.EXECUTING
                            if (run.status === PayrollRunStatus.READY) return PayrollRunStatus.READY
                            return PayrollRunStatus.DRAFT
                        })()

                        const targetEventIndex = (() => {
                            for (let i = statusEvents.length - 1; i >= 0; i -= 1) {
                                if (statusEvents[i]?.status === timelineAnchorStatus) {
                                    return i
                                }
                            }
                            return -1
                        })()

                        const relevantEvents = targetEventIndex === -1
                            ? statusEvents
                            : statusEvents.slice(0, targetEventIndex + 1)

                        const stepTimes: Partial<Record<PayrollRunStatus, string>> = {}
                        let lastPickedIndex = -1
                        steps.forEach((step) => {
                            let foundIndex = -1
                            for (let i = relevantEvents.length - 1; i > lastPickedIndex; i -= 1) {
                                if (relevantEvents[i]?.status === step) {
                                    foundIndex = i
                                    break
                                }
                            }
                            if (foundIndex !== -1) {
                                stepTimes[step] = relevantEvents[foundIndex]?.at
                                lastPickedIndex = foundIndex
                            }
                        })

                        const getTime = (status: PayrollRunStatus) => stepTimes[status]

                        const progressIndex = steps.indexOf(timelineAnchorStatus)

                        // Calculate progress percentage for the line width
                        const totalSegments = steps.length - 1
                        const progressPercent = Math.max(0, Math.min((progressIndex / totalSegments) * 100, 100))

                        return (
                            <div className="relative mx-4 mt-8 min-h-[88px]">
                                {/* Lines */}
                                <div className="absolute top-[5px] left-[60px] right-[60px] h-0.5 z-0" aria-hidden="true">
                                    <div className="absolute top-0 bottom-0 bg-muted w-full" />
                                    <div
                                        className="absolute top-0 bottom-0 transition-all duration-500 bg-primary"
                                        style={{
                                            width: `${progressPercent}%`
                                        }}
                                    />
                                </div>

                                {/* Steps */}
                                <div className="relative z-10 flex justify-between" role="list" aria-label="Run lifecycle timeline">
                                    {steps.map((step, index) => {
                                        const isReached = index <= progressIndex
                                        const isCurrent = index === progressIndex
                                        const isFailureRun = (
                                            run.status === PayrollRunStatus.FAILED || run.status === PayrollRunStatus.PARTIAL_FAILED
                                        )
                                        const isCurrentFailureAnchor = isCurrent && isFailureRun

                                        // Determine node state colors
                                        let nodeColorClass = 'border-muted-foreground/30 bg-background'
                                        let ringClass = ''

                                        if (isReached) {
                                            nodeColorClass = 'border-primary bg-primary'
                                            if (isCurrent) ringClass = 'ring-4 ring-primary/20'
                                        }
                                        if (isCurrentFailureAnchor) {
                                            nodeColorClass = 'border-destructive bg-destructive'
                                            ringClass = 'ring-4 ring-destructive/20'
                                        }

                                        const time = getTime(step)

                                        return (
                                            <div key={step} className="flex flex-col items-center w-[120px] relative group" role="listitem">
                                                {/* Node */}
                                                <div
                                                    className={`w-3 h-3 rounded-full border-2 z-20 transition-all duration-300 ${nodeColorClass} ${ringClass}`}
                                                    aria-current={isCurrent ? 'step' : undefined}
                                                />

                                                {/* Label */}
                                                <div className={`mt-3 text-[13px] font-medium tempo-mono transition-colors duration-300 ${isReached ? 'text-foreground' : 'text-muted-foreground'}`}>
                                                    {labels[step]}
                                                    {isCurrent ? <span className="sr-only"> current stage</span> : null}
                                                </div>

                                                {/* Time */}
                                                <div className="text-[10px] text-muted-foreground mt-1 h-4 font-mono">
                                                    {time ? new Intl.DateTimeFormat(undefined, {
                                                        month: 'short',
                                                        day: 'numeric',
                                                        hour: 'numeric',
                                                        minute: 'numeric'
                                                    }).format(new Date(time)) : '—'}
                                                </div>
                                            </div>
                                        )
                                    })}
                                </div>
                            </div>
                        )
                    })()}
                </div>

                {/* Items 列表 */}
                <div className="-mx-4 pt-6 px-4 tempo-t-border rounded-t-xl">
                    <div className="pb-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                        <div>
                            <h2 className="text-[13px] font-semibold text-foreground tempo-mono">Items</h2>
                            <p className="text-[13px] tempo-muted sm:whitespace-nowrap">
                                Manage recipient addresses and amounts for this run.
                            </p>
                            <p className="text-[13px] tempo-muted sm:whitespace-nowrap">
                                Plan limit: up to {maxItemsPerRunText} items per run.
                            </p>
                        </div>
                        <div className="w-full flex items-center justify-end gap-2">
                            {itemsBlockedCount > 0 ? (
                                <TooltipProvider delayDuration={100} skipDelayDuration={0}>
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <label className="mr-1 inline-flex h-8 items-center gap-2 rounded-sm px-1.5 text-[12px] tempo-mono tempo-muted cursor-pointer select-none">
                                                <input
                                                    type="checkbox"
                                                    className="m-0 h-3.5 w-3.5 rounded-sm border border-[var(--tempo-border)] bg-background text-foreground accent-foreground cursor-pointer"
                                                    checked={showBlockedOnly}
                                                    onChange={(event) => setShowBlockedOnly(event.target.checked)}
                                                    disabled={loading || isItemsLoading}
                                                />
                                                <span className={showBlockedOnly ? "text-foreground/90" : undefined}>
                                                    Blocked
                                                </span>
                                                <span className="tempo-muted">({itemsBlockedCount})</span>
                                            </label>
                                        </TooltipTrigger>
                                        <TooltipContent side="bottom" align="end" className="tempo-popover">
                                            Show only recipients blocked by address allowlist.
                                        </TooltipContent>
                                    </Tooltip>
                                </TooltipProvider>
                            ) : null}
                            {canDraftRun && !isItemsLocked && items.length > 0 && (
                                <ClearItemsModal
                                    isOpen={isClearItemsDialogOpen}
                                    onOpenChange={setIsClearItemsDialogOpen}
                                    onConfirm={handleClearItems}
                                    isClearing={isClearingItems}
                                    isExecutionInProgress={isExecutionInProgress}
                                    showTrigger={false}
                                />
                            )}
                            {canDraftRun && !isItemsLocked && items.length > 0 && (
                                <RemoveSelectedItemsModal
                                    isOpen={isRemoveSelectedDialogOpen}
                                    onOpenChange={setIsRemoveSelectedDialogOpen}
                                    onConfirm={() => { void handleClearSelected() }}
                                    isRemoving={isClearingSelected}
                                    selectedCount={selectedItemIds.size}
                                    showTrigger={false}
                                />
                            )}

                            {canDraftRun && !isItemsLocked && (
                                <>
                                    {!isSelectMode && (
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    className="h-8 px-2 flex items-center gap-2 rounded-sm hover:bg-transparent group cursor-pointer"
                                                    disabled={isExecutionInProgress || isItemMutating || isAddItemModalOpen || isEditItemModalOpen || isRemoveItemModalOpen}
                                                >
                                                    <span className="tempo-text-action">Add</span>
                                                    <ChevronsUpDown className="h-3 w-3 opacity-30 group-hover:opacity-100 transition-opacity" />
                                                </Button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end" className="w-40 tempo-popover shadow-none rounded-lg p-1">
                                                <DropdownMenuItem
                                                    onSelect={() => {
                                                        handleOpenAddItemModal()
                                                    }}
                                                    disabled={isExecutionInProgress || isItemMutating || isAddItemModalOpen || isEditItemModalOpen || isRemoveItemModalOpen}
                                                >
                                                    Add Item
                                                </DropdownMenuItem>
                                                <DropdownMenuItem
                                                    onSelect={() => {
                                                        setIsImportModalOpen(true)
                                                    }}
                                                    disabled={isFreePlan || isExecutionInProgress || isItemMutating || isAddItemModalOpen || isEditItemModalOpen || isRemoveItemModalOpen}
                                                    title={isFreePlan ? "Import CSV is available on Pro / Unlimited" : undefined}
                                                >
                                                    Import CSV
                                                </DropdownMenuItem>
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    )}

                                    {items.length > 0 && (
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            className="h-8 px-2 rounded-sm hover:bg-transparent cursor-pointer"
                                            disabled={isExecutionInProgress || isItemMutating || isAddItemModalOpen || isEditItemModalOpen || isRemoveItemModalOpen || isClearingSelected}
                                            onClick={() => {
                                                if (isSelectMode) {
                                                    setIsSelectMode(false)
                                                    setSelectedItemIds(new Set())
                                                    return
                                                }
                                                setIsSelectMode(true)
                                                setSelectedItemIds(new Set())
                                            }}
                                        >
                                            <span className="tempo-text-action">
                                                {isSelectMode ? "Cancel" : "Select"}
                                            </span>
                                        </Button>
                                    )}

                                    {items.length > 0 && (
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            className="h-8 pl-2 pr-0 rounded-sm hover:bg-transparent cursor-pointer"
                                            disabled={
                                                isExecutionInProgress
                                                || isItemMutating
                                                || isAddItemModalOpen
                                                || isEditItemModalOpen
                                                || isRemoveItemModalOpen
                                                || (isSelectMode ? (selectedItemIds.size === 0 || isClearingSelected) : isClearingItems)
                                            }
                                            onClick={() => {
                                                if (isSelectMode) {
                                                    setIsRemoveSelectedDialogOpen(true)
                                                    return
                                                }
                                                setIsClearItemsDialogOpen(true)
                                            }}
                                        >
                                            <span className="tempo-text-action">
                                                {isSelectMode ? `Remove (${selectedItemIds.size})` : "Clear"}
                                            </span>
                                        </Button>
                                    )}
                                </>
                            )}
                        </div>
                    </div>

                    <div className="-mx-4">
                        <TooltipProvider delayDuration={100} skipDelayDuration={0}>
                            <Table className="border-separate border-spacing-0">
                            <TableHeader className="[&_tr]:border-none">
                                    <TableRow className="hover:bg-transparent border-none">
                                    <TableHead className="w-[1%] h-10 tracking-wider text-[13px] tempo-muted tempo-mono whitespace-nowrap bg-background pl-4 border-t border-[var(--tempo-border)] first:rounded-tl-xl">Recipient Address</TableHead>
                                    <TableHead className="w-[112px] h-10 tracking-wider text-right text-[13px] tempo-muted tempo-mono whitespace-nowrap bg-background border-t border-[var(--tempo-border)]">Amount</TableHead>
                                    <TableHead className="w-[180px] h-10 tracking-wider text-[13px] tempo-muted tempo-mono whitespace-nowrap bg-background border-t border-[var(--tempo-border)]">Reference</TableHead>
                                    <TableHead className="h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Note</TableHead>
                                    <TableHead className="w-[130px] h-10 pr-4 tracking-wider text-right text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] last:rounded-tr-xl">
                                        {isSelectMode && items.length > 0 ? (
                                            <div className="flex items-center justify-end gap-2">
                                                <span className="pr-1">Actions</span>
                                                <Tooltip>
                                                    <TooltipTrigger asChild>
                                                        <input
                                                            ref={selectAllCheckboxRef}
                                                            type="checkbox"
                                                            className="m-0 h-3.5 w-3.5 rounded-sm border border-[var(--tempo-border)] bg-background text-foreground accent-foreground cursor-pointer"
                                                            checked={isAllItemsOnPageSelected}
                                                            onChange={(event) => {
                                                                const checked = event.target.checked
                                                                setSelectedItemIds((previous) => {
                                                                    const next = new Set(previous)
                                                                    if (checked) {
                                                                        items.forEach((item) => next.add(item.id))
                                                                    } else {
                                                                        items.forEach((item) => next.delete(item.id))
                                                                    }
                                                                    return next
                                                                })
                                                            }}
                                                            aria-label="Select all items on this page"
                                                        />
                                                    </TooltipTrigger>
                                                    <TooltipContent side="bottom" align="end" className="tempo-popover">
                                                        Select all items on this page.
                                                    </TooltipContent>
                                                </Tooltip>
                                            </div>
                                        ) : (
                                            <span className="block text-right">Actions</span>
                                        )}
                                    </TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {isItemsLoading ? (
                                    [...Array(25)].map((_, index) => (
                                        <TableRow key={`items-loading-${index}`} className="h-12 hover:bg-transparent">
                                            <TableCell className={`w-[1%] pl-4 ${index === 0 ? "border-t border-b first:rounded-tl-xl" : "border-b"} border-[var(--tempo-border)] tempo-divider-dashed`}>
                                                <Skeleton className="h-3 w-[320px]" />
                                            </TableCell>
                                            <TableCell className={`w-[112px] ${index === 0 ? "border-t border-b" : "border-b"} border-[var(--tempo-border)] tempo-divider-dashed`}>
                                                <div className="flex justify-end">
                                                    <Skeleton className="h-3 w-20" />
                                                </div>
                                            </TableCell>
                                            <TableCell className={`w-[180px] ${index === 0 ? "border-t border-b" : "border-b"} border-[var(--tempo-border)] tempo-divider-dashed`}>
                                                <Skeleton className="h-3 w-24" />
                                            </TableCell>
                                            <TableCell className={`${index === 0 ? "border-t border-b" : "border-b"} border-[var(--tempo-border)] tempo-divider-dashed`}>
                                                <Skeleton className="h-3 w-32" />
                                            </TableCell>
                                            <TableCell className={`w-[130px] pr-4 ${index === 0 ? "border-t border-b last:rounded-tr-xl" : "border-b"} border-[var(--tempo-border)]`}>
                                                <div className="flex justify-end">
                                                    <Skeleton className="h-3 w-20" />
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    ))
                                ) : items.length === 0 ? (
                                    <TableRow className="h-12 hover:bg-transparent ">
                                        <TableCell colSpan={5} className="text-[13px] pl-4 text-muted-foreground border-t border-[var(--tempo-border)] first:rounded-tl-xl last:rounded-tr-xl">
                                            {showBlockedOnly
                                                ? "No blocked recipients in this run."
                                                : "No recipients yet. Import a CSV or add recipients manually."}
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    items.map((item, index) => (
                                    <TableRow key={item.id} className="h-12 hover:bg-muted/50 [&>td]:h-12 [&>td]:py-0 [&>td]:align-middle">
                                        <TableCell className={`w-[1%] whitespace-nowrap pl-4 ${index === 0 ? "border-t border-b first:rounded-tl-xl" : "border-b"} border-[var(--tempo-border)] tempo-divider-dashed`}>
                                            <div className="inline-flex items-center gap-2 text-[13px] font-mono text-foreground/80">
                                                <span className="whitespace-nowrap">
                                                    {formatAddressFull(item.payeeAddress)}
                                                </span>
                                                <CopyButton
                                                    value={item.payeeAddress}
                                                    className="h-4 w-4 -ml-1 shrink-0"
                                                    iconClassName="h-2.5 w-2.5"
                                                    title="Copy recipient address"
                                                    ariaLabel="Copy recipient address"
                                                />
                                                <span className="ml-2 inline-flex items-center gap-1">
                                                    <Tooltip>
                                                        <TooltipTrigger asChild>
                                                            <span className="inline-flex items-center rounded-full border border-[var(--tempo-border)] px-1 py-[1px] text-[9px] leading-none tracking-wide tempo-mono text-muted-foreground/80 uppercase">
                                                                Seq {item.txSequence}
                                                            </span>
                                                        </TooltipTrigger>
                                                        <TooltipContent side="bottom" align="start" className="tempo-popover">
                                                            Transaction sequence for this item.
                                                        </TooltipContent>
                                                    </Tooltip>
                                                    <Tooltip>
                                                        <TooltipTrigger asChild>
                                                            <span className={`inline-flex items-center rounded-full border px-1 py-[1px] text-[9px] leading-none tracking-wide tempo-mono uppercase ${
                                                                item.status === 'settled'
                                                                    ? 'border-[var(--tempo-green)]/30 text-[var(--tempo-green)]/80'
                                                                    : 'border-[var(--tempo-border)] text-muted-foreground/80'
                                                            }`}>
                                                                {item.status}
                                                            </span>
                                                        </TooltipTrigger>
                                                        <TooltipContent side="bottom" align="start" className="tempo-popover">
                                                            {getItemStatusTooltip(item.status)}
                                                        </TooltipContent>
                                                    </Tooltip>
                                                    {item.whitelistStatus === "blocked" ? (
                                                        <Tooltip>
                                                            <TooltipTrigger asChild>
                                                                <span className="inline-flex items-center rounded-full border px-1 py-[1px] text-[9px] leading-none tracking-wide tempo-mono uppercase border-[color:color-mix(in_oklab,var(--tempo-error)_24%,white)] text-[color:color-mix(in_oklab,var(--tempo-error)_78%,black)]">
                                                                    Blocked
                                                                </span>
                                                            </TooltipTrigger>
                                                            <TooltipContent side="bottom" align="start" className="tempo-popover">
                                                                Recipient is blocked by address allowlist policy.
                                                            </TooltipContent>
                                                        </Tooltip>
                                                    ) : null}
                                                </span>
                                            </div>
                                        </TableCell>
                                        <TableCell className={`font-mono w-[112px] whitespace-nowrap text-right tempo-numeric text-[13px] text-foreground ${index === 0 ? "border-t border-b" : "border-b"} border-[var(--tempo-border)] tempo-divider-dashed`}>
                                            {formatAmountForTable(item.amount)}
                                        </TableCell>
                                        <TableCell className={`w-[180px] ${index === 0 ? "border-t border-b" : "border-b"} border-[var(--tempo-border)] tempo-divider-dashed`}>
                                            <div className="text-[13px] text-muted-foreground font-medium whitespace-nowrap overflow-hidden text-ellipsis">{item.reference || "—"}</div>
                                        </TableCell>
                                        <TableCell className={`${index === 0 ? "border-t border-b" : "border-b"} border-[var(--tempo-border)] tempo-divider-dashed`}>
                                            <div className="text-[13px] text-muted-foreground truncate max-w-full">{item.note || "—"}</div>
                                        </TableCell>
                                        <TableCell className={`w-[130px] text-right pr-4 ${index === 0 ? "border-t border-b last:rounded-tr-xl" : "border-b"} border-[var(--tempo-border)]`}>
                                            {!canDraftRun || isItemsLocked ? (
                                                <span className="text-[12px] tempo-muted">-</span>
                                            ) : isSelectMode ? (
                                                <label className="flex h-full items-center justify-end w-full cursor-pointer">
                                                    <input
                                                        type="checkbox"
                                                        className="m-0 h-3.5 w-3.5 rounded-sm border border-[var(--tempo-border)] bg-background text-foreground accent-foreground cursor-pointer"
                                                        checked={selectedItemIds.has(item.id)}
                                                        onChange={(event) => {
                                                            const checked = event.target.checked
                                                            setSelectedItemIds((previous) => {
                                                                const next = new Set(previous)
                                                                if (checked) {
                                                                    next.add(item.id)
                                                                } else {
                                                                    next.delete(item.id)
                                                                }
                                                                return next
                                                            })
                                                        }}
                                                        disabled={isClearingSelected}
                                                        aria-label={`Select item ${item.id}`}
                                                    />
                                                </label>
                                            ) : (
                                                <div className="flex h-full justify-end items-center gap-4">
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        className="h-8 px-0 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 hover:!text-[var(--tempo-blue)] cursor-pointer"
                                                        onClick={() => handleStartEditItem(item)}
                                                        disabled={isItemMutating || isAddItemModalOpen}
                                                    >
                                                        Edit
                                                    </Button>
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        className="h-8 px-0 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 hover:!text-destructive cursor-pointer"
                                                        onClick={() => handleStartRemoveItem(item)}
                                                        disabled={isItemMutating || isAddItemModalOpen || isEditItemModalOpen || isRemoveItemModalOpen}
                                                    >
                                                        Remove
                                                    </Button>
                                                </div>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                )))}
                            </TableBody>
                        </Table>
                        </TooltipProvider>
                    </div>

                    {renderPagination()}
                </div>

                <AddRunItemModal
                    isOpen={isAddItemModalOpen}
                    onClose={handleCloseAddItemModal}
                    onSubmit={handleSubmitAddItem}
                    tokenDecimals={run?.tokenDecimals ?? 0}
                    allowReferenceInput={!isFreePlan}
                />
                <EditRunItemModal
                    isOpen={isEditItemModalOpen}
                    item={editingItem}
                    onClose={handleCloseEditItemModal}
                    onSubmit={handleSubmitEditItem}
                    tokenDecimals={run?.tokenDecimals ?? 0}
                    allowReferenceInput={!isFreePlan}
                />
                <RemoveRunItemModal
                    isOpen={isRemoveItemModalOpen}
                    item={removingItem}
                    tokenDecimals={run?.tokenDecimals ?? 0}
                    onClose={handleCloseRemoveItemModal}
                    onConfirm={handleRemoveItem}
                />
                <ExportRunStatementModal
                    open={isExportModalOpen}
                    onOpenChange={setIsExportModalOpen}
                    runId={runId}
                />
                <TxSequenceDetailsModal
                    open={isTxSequenceDetailsOpen}
                    onOpenChange={setIsTxSequenceDetailsOpen}
                    snapshots={run?.transactionSnapshots}
                />
                <UpdateRunModal
                    open={isUpdateRunModalOpen}
                    onOpenChange={setIsUpdateRunModalOpen}
                    initialPeriod={run.period}
                    initialPurpose={run.purpose}
                    isSubmitting={isUpdatingRun}
                    errorMessage={updateRunError}
                    onConfirm={(payload) => {
                        void handleUpdateRun(payload)
                    }}
                />
                <DeleteRunModal
                    open={isDeleteRunModalOpen}
                    onOpenChange={setIsDeleteRunModalOpen}
                    runId={run.id}
                    period={run.period}
                    purpose={run.purpose}
                    isSubmitting={isDeletingRun}
                    errorMessage={deleteRunError}
                    onConfirm={() => {
                        void handleDeleteRun()
                    }}
                />
            </div>

            {/* Import Modal */}
            <ImportModal
                runId={runId}
                isOpen={isImportModalOpen}
                onClose={() => setIsImportModalOpen(false)}
                onSuccess={handleImportSuccess}
            />

            <ExecuteWizardModal
                open={isExecuteWizardOpen && !!executionWalletAddress}
                onOpenChange={(open) => {
                    setIsExecuteWizardOpen(open)
                }}
                runId={runId}
                runIndex={run?.runIndex ?? 0}
                runStatus={run?.status as PayrollRunStatus}
                runWalletAddress={executionWalletAddress as Address}
                runFeeTokenAddress={(run?.feeTokenAddress as Address | null | undefined) ?? null}
                runTokenAddress={run?.tokenAddress as Address}
                runTokenDecimals={run?.tokenDecimals ?? 6}
                fetchExecutionItems={() => fetchAllItems(runId)}
                refreshRun={refreshRunExecutionData}
                patchRun={patchRun}
            />
            <ExecuteResumeModal
                open={isResumeModalOpen && !!executionWalletAddress}
                onOpenChange={(open) => {
                    setIsResumeModalOpen(open)
                }}
                runId={runId}
                runIndex={run?.runIndex ?? 0}
                runMetadata={run?.metadata}
                runWalletAddress={executionWalletAddress as Address}
                runFeeTokenAddress={(run?.feeTokenAddress as Address | null | undefined) ?? null}
                runTokenAddress={run?.tokenAddress as Address}
                runTokenDecimals={run?.tokenDecimals ?? 6}
                runTransactionSnapshots={run?.transactionSnapshots}
                fetchExecutionItems={() => fetchAllItems(runId)}
                refreshRun={refreshRunExecutionData}
                patchRun={patchRun}
            />

        </Layout>
    )
}
