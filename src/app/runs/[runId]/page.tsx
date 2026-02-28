"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { Layout } from "@/components/layout/layout"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ExecuteWizardModal } from "@/components/execute/execute-wizard-modal"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
    getRun,
    getRunTimeline,
    listItems,
    fetchAllItems,
    createItem,
    updateItem,
    deleteItem,
    cancelExecute,
    cancelRunReady,
    submitReinspect,
    clearDraftItems,
    PayrollRunStatus,
    markRunReady,
} from "@/lib/api/runs"
import type {
    Run,
    Item,
    RunTimelineLog,
} from "@/lib/api/runs"
import { useAuth } from "@/components/auth/auth-provider"
import { useOrgStore } from "@/stores/use-org-store"
import { useBillingStore } from "@/stores/use-billing-store"
import { useToastStore } from "@/stores/toast-store"
import { ImportModal } from "@/components/items/import-modal"
import { ClearItemsModal } from "@/components/items/clear-items-modal"
import { AddRunItemModal, type NewRunItemInput } from "@/components/items/add-run-item-modal"
import { EditRunItemModal, type EditRunItemInput } from "@/components/items/edit-run-item-modal"
import { RemoveRunItemModal } from "@/components/items/remove-run-item-modal"
import { PaginationSimple } from "@/components/ui/pagination-simple"
import { RefreshCw, Download, Loader2 } from "lucide-react"
import { CopyButton } from "@/components/common/copy-button"
import { Address, formatUnits, getAddress } from "viem"
import { useConnection } from "wagmi"
import { chainLabelById } from "@/constants/chains"
import { ExportRunStatementModal } from "@/components/runs/export-run-statement-modal"
import { Switch } from "@/components/ui/switch"
import { Input } from "@/components/ui/input"
import { getLatestAccessKeyByAccountAddress } from "@/lib/access-key-storage"


export default function RunDetailPage() {
    const router = useRouter()
    const params = useParams()
    const runId = params.runId as string
    const { currentOrgId, organizations } = useOrgStore()
    const { billingSnapshot, billingLoaded } = useBillingStore()
    const pushToast = useToastStore((state) => state.pushToast)
    const { address, isConnected } = useConnection()

    const activeOrgIdRef = useRef<string | undefined>(undefined)
    useAuth()
    const [run, setRun] = useState<Run | null>(null)
    const [items, setItems] = useState<Item[]>([])
    const [timelineLogs, setTimelineLogs] = useState<RunTimelineLog[]>([])
    const [loading, setLoading] = useState(true)
    const [isItemsLoading, setIsItemsLoading] = useState(false)


    // Import modal state
    const [isImportModalOpen, setIsImportModalOpen] = useState(false)
    const [isClearItemsDialogOpen, setIsClearItemsDialogOpen] = useState(false)
    const [isClearingItems, setIsClearingItems] = useState(false)
    const [isExecutionModalOpen, setIsExecutionModalOpen] = useState(false)
    const [wizardMode, setWizardMode] = useState<'fresh' | 'resume'>('fresh')
    const [isCancelingExecution, setIsCancelingExecution] = useState(false)
    // const [pendingTxHash, setPendingTxHash] = useState<string | null>(null)
    const [refreshCountdown, setRefreshCountdown] = useState(30)
    const [isRefreshing, setIsRefreshing] = useState(false)
    const [isReinspecting, setIsReinspecting] = useState(false)
    const [isMarkingReady, setIsMarkingReady] = useState(false)
    const [isCancelingReady, setIsCancelingReady] = useState(false)
    const [isExportModalOpen, setIsExportModalOpen] = useState(false)
    const refreshCooldownRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    const [executionItems, setExecutionItems] = useState<Item[]>([])
    const [isPreparingExecution, setIsPreparingExecution] = useState(false)
    const [useAccessKey, setUseAccessKey] = useState(false)
    const [useConcurrentTx, setUseConcurrentTx] = useState(false)
    const [useScheduledTx, setUseScheduledTx] = useState(false)
    const [scheduledValidAfterInput, setScheduledValidAfterInput] = useState("")
    const [scheduledValidBeforeInput, setScheduledValidBeforeInput] = useState("")
    const [useCustomFeeToken, setUseCustomFeeToken] = useState(false)
    const [hasStoredAccessKey, setHasStoredAccessKey] = useState(false)
    const [isAccessKeyLoading, setIsAccessKeyLoading] = useState(false)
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

    // Pagination State
    const ITEMS_PER_PAGE = 50
    const [viewModePage, setViewModePage] = useState(1)
    const [viewModeHasMore, setViewModeHasMore] = useState(false)

    // const isPageLocked = isExecuting || isCancelingExecution || executionActionPending
    const isItemsLocked = run?.status !== PayrollRunStatus.DRAFT
    const shouldShowRefresh = run?.status === PayrollRunStatus.SUBMITTED
    const hasEverSubmitted = timelineLogs.some((log) => log.toStatus === PayrollRunStatus.SUBMITTED)
    const hasDraftToExecuting = timelineLogs.some((log) => (
        log.fromStatus === PayrollRunStatus.DRAFT
        && log.toStatus === PayrollRunStatus.EXECUTING
    ))
    const isExecutionInProgress = isPreparingExecution || isExecutionModalOpen
    const isItemMutating = isSubmittingAdd || isSubmittingEdit || removingItemId !== null
    const executionWalletAddress = ((run?.walletAddress as Address | null) ?? (isConnected && address ? (address as Address) : null))
    const executionFeeTokenAddress = ((run?.feeTokenAddress as Address | null) ?? (run?.tokenAddress as Address | null))
    const scheduledWindowError = (() => {
        if (!useScheduledTx) return null
        if (!scheduledValidAfterInput || !scheduledValidBeforeInput) return null
        const startMs = new Date(scheduledValidAfterInput).getTime()
        const endMs = new Date(scheduledValidBeforeInput).getTime()
        if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return "Invalid schedule time."
        return endMs > startMs ? null : "End time must be later than start time."
    })()
    const localTimezoneLabel = (() => {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "Local"
        const offsetMinutes = -new Date().getTimezoneOffset()
        const sign = offsetMinutes >= 0 ? "+" : "-"
        const abs = Math.abs(offsetMinutes)
        const hh = String(Math.floor(abs / 60)).padStart(2, "0")
        const mm = String(abs % 60).padStart(2, "0")
        return `${tz} (UTC${sign}${hh}:${mm})`
    })()

    const canOpenWizard = (run?.itemCount ?? items.length) > 0
        && !isImportModalOpen
        && !isClearItemsDialogOpen
        && !isClearingItems
        && !isAddItemModalOpen
        && !isEditItemModalOpen
        && !isRemoveItemModalOpen
        && !isItemMutating
        && !isExecutionInProgress
        && !scheduledWindowError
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
    const canContinue = run?.status === PayrollRunStatus.EXECUTING && !hasEverSubmitted && canExecuteRun
    const canCancel = run?.status === PayrollRunStatus.EXECUTING && !hasEverSubmitted && canExecuteRun
    const canReinspect = run?.status === PayrollRunStatus.FAILED && hasEverSubmitted && canExecuteRun
    const canReexecute = run?.status === PayrollRunStatus.FAILED && !hasEverSubmitted && !hasDraftToExecuting && canExecuteRun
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
    const canToggleExecutionOptionsByRole = currentOrgRole === "owner" || currentOrgRole === "executor"
    const canToggleUseAccessKey = canToggleExecutionOptionsByRole && canUseAccessKeyCapability && hasStoredAccessKey && isConnected && Boolean(address)
    const scheduledValidAfterSec = useScheduledTx && scheduledValidAfterInput
        ? Math.floor(new Date(scheduledValidAfterInput).getTime() / 1000)
        : undefined
    const scheduledValidBeforeSec = useScheduledTx && scheduledValidBeforeInput
        ? Math.floor(new Date(scheduledValidBeforeInput).getTime() / 1000)
        : undefined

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

    useEffect(() => {
        if (!address || !isConnected) {
            setHasStoredAccessKey(false)
            setUseAccessKey(false)
            setIsAccessKeyLoading(false)
            return
        }

        let active = true
        setIsAccessKeyLoading(true)
        getLatestAccessKeyByAccountAddress(address)
            .then((record) => {
                if (!active) return
                const hasKey = Boolean(record?.accessKeyAddress)
                setHasStoredAccessKey(hasKey)
                if (!hasKey) {
                    setUseAccessKey(false)
                }
            })
            .catch(() => {
                if (!active) return
                setHasStoredAccessKey(false)
                setUseAccessKey(false)
            })
            .finally(() => {
                if (active) setIsAccessKeyLoading(false)
            })

        return () => {
            active = false
        }
    }, [address, isConnected])

    useEffect(() => {
        if (!canToggleUseAccessKey) {
            setUseAccessKey(false)
        }
    }, [canToggleUseAccessKey])

    useEffect(() => {
        if (!canUseCustomFeeTokenCapability) {
            setUseCustomFeeToken(false)
        }
    }, [canUseCustomFeeTokenCapability])

    useEffect(() => {
        if (!canUseConcurrentTxCapability) {
            setUseConcurrentTx(false)
        }
    }, [canUseConcurrentTxCapability])

    useEffect(() => {
        if (!canUseScheduledTxCapability) {
            setUseScheduledTx(false)
        }
    }, [canUseScheduledTxCapability])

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
    }, [runId, currentOrgId])

    // Load run and items data
    useEffect(() => {
        if (!runId || !currentOrgId) {
            setLoading(false)
            return
        }

        setLoading(true)

        const loadData = async () => {
            try {
                const [runData, itemsData, timelineData] = await Promise.all([
                    getRun(runId),
                    listItems(runId, { limit: ITEMS_PER_PAGE, offset: 0 }),
                    getRunTimeline(runId)
                ])

                setRun(runData)
                setItems(itemsData.items)
                setViewModeHasMore(itemsData.hasMore)
                setTimelineLogs(timelineData.logs)
            } catch (error) {
                console.error('Failed to load run detail:', error)
                setRun(null)
                setItems([])
                setTimelineLogs([])
            } finally {
                setLoading(false)
            }
        }

        loadData()
    }, [runId, currentOrgId, router])

    useEffect(() => {
        if (!runId) return
        if (!run?.itemCount) return

        const totalPages = Math.max(1, Math.ceil(run.itemCount / ITEMS_PER_PAGE))
        if (viewModePage <= totalPages) return

        const nextPage = totalPages
        const offset = (nextPage - 1) * ITEMS_PER_PAGE

        setIsItemsLoading(true)
        listItems(runId, { limit: ITEMS_PER_PAGE, offset })
            .then((itemsData) => {
                setItems(itemsData.items)
                setViewModeHasMore(itemsData.hasMore)
                setViewModePage(nextPage)
            })
            .catch((error) => {
                console.error('Failed to change page:', error)
            })
            .finally(() => {
                setIsItemsLoading(false)
            })
    }, [ITEMS_PER_PAGE, run?.itemCount, runId, viewModePage])

    const handleOpenWizard = async (mode: 'fresh' | 'resume') => {
        if (!runId) return
        if (isPreparingExecution) return
        if (!canExecuteRun) return
        if (!canOpenWizard) return
        if (mode === 'fresh' && isRunsQuotaReached) return
        if (!isConnected || !address) {
            pushToast({
                tone: "error",
                title: "Wallet connection required",
                description: "Connect the assigned wallet before starting execution.",
            })
            return
        }
        if (run?.walletAddress && run.walletAddress.toLowerCase() !== address.toLowerCase()) {
            pushToast({
                tone: "error",
                title: "Wallet mismatch",
                description: "Switch to the run wallet before starting execution.",
            })
            return
        }

        setIsPreparingExecution(true)
        try {
            const allItems = await fetchAllItems(runId)
            setExecutionItems(allItems)
            setWizardMode(mode)
            setIsExecutionModalOpen(true)
        } catch (error) {
            console.error('Failed to prepare execution items:', error)
            setIsPreparingExecution(false)
            return
        } finally {
            setIsPreparingExecution(false)
        }
    }

    const handleViewModePageChange = useCallback(async (newPage: number) => {
        if (!runId) return
        setIsItemsLoading(true)
        try {
            const offset = (newPage - 1) * ITEMS_PER_PAGE
            const itemsData = await listItems(runId, { limit: ITEMS_PER_PAGE, offset })
            setItems(itemsData.items)
            setViewModeHasMore(itemsData.hasMore)
            setViewModePage(newPage)
        } catch (error) {
            console.error('Failed to change page:', error)
        } finally {
            setIsItemsLoading(false)
        }
    }, [ITEMS_PER_PAGE, runId])

    const refreshRunAndItemsByPage = useCallback(async (page: number) => {
        if (!runId) throw new Error("Run context is missing")

        const safePage = Math.max(1, page)
        const offset = (safePage - 1) * ITEMS_PER_PAGE

        setIsItemsLoading(true)
        try {
            const [runData, itemsData] = await Promise.all([
                getRun(runId),
                listItems(runId, { limit: ITEMS_PER_PAGE, offset }),
            ])

            if (safePage > 1 && itemsData.items.length === 0) {
                const fallbackPage = safePage - 1
                const fallbackOffset = (fallbackPage - 1) * ITEMS_PER_PAGE
                const fallbackItemsData = await listItems(runId, { limit: ITEMS_PER_PAGE, offset: fallbackOffset })
                setRun(runData)
                setItems(fallbackItemsData.items)
                setViewModeHasMore(fallbackItemsData.hasMore)
                setViewModePage(fallbackPage)
                return
            }

            setRun(runData)
            setItems(itemsData.items)
            setViewModeHasMore(itemsData.hasMore)
            setViewModePage(safePage)
        } catch (error) {
            console.error('Failed to refresh run/items:', error)
            throw error
        } finally {
            setIsItemsLoading(false)
        }
    }, [ITEMS_PER_PAGE, runId])

    const refreshRunData = useCallback(async () => {
        if (!runId) return

        try {
            // Refresh run info and items (keeping current page)
            const offset = (viewModePage - 1) * ITEMS_PER_PAGE
            const [runData, itemsData, timelineData] = await Promise.all([
                getRun(runId),
                listItems(runId, { limit: ITEMS_PER_PAGE, offset }),
                getRunTimeline(runId)
            ])
            setRun(runData)
            setItems(itemsData.items)
            setViewModeHasMore(itemsData.hasMore)
            setTimelineLogs(timelineData.logs)
        } catch (error) {
            console.error('Failed to refresh run data:', error)
        }
    }, [ITEMS_PER_PAGE, runId, viewModePage])

    // TODO: Add user-facing feedback (toast/banner) for reinspect trigger result and pending reconciliation state
    const handleReinspectRun = async () => {
        if (!runId || isReinspecting) return

        setIsReinspecting(true)
        try {
            await submitReinspect(runId)
            await refreshRunData()
        } catch (error) {
            console.error('Failed to reinspect run:', error)
        } finally {
            setIsReinspecting(false)
        }
    }

    const handleMarkReady = async () => {
        if (!runId || isMarkingReady) return

        setIsMarkingReady(true)
        try {
            const updatedRun = await markRunReady(runId)
            setRun(updatedRun)
            await refreshRunData()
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
            await refreshRunData()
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
            await refreshRunData()
        } finally {
            setRefreshCountdown(30)
            if (refreshCooldownRef.current) {
                clearTimeout(refreshCooldownRef.current)
            }
            refreshCooldownRef.current = setTimeout(() => {
                setIsRefreshing(false)
            }, 1200)
        }
    }, [isRefreshing, refreshRunData])

    useEffect(() => {
        if (!shouldShowRefresh) {
            setRefreshCountdown(30)
            return
        }

        const interval = setInterval(() => {
            setRefreshCountdown((prev) => (prev <= 1 ? 0 : prev - 1))
        }, 1000)

        return () => {
            clearInterval(interval)
        }
    }, [shouldShowRefresh, handleRefresh, isRefreshing])

    useEffect(() => {
        if (!shouldShowRefresh) return
        if (refreshCountdown !== 0) return
        if (isRefreshing) return

        handleRefresh()
    }, [refreshCountdown, shouldShowRefresh, isRefreshing, handleRefresh])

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
                note: payload.note?.trim() || undefined,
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
            const nextRemainingCount = Math.max(0, (run?.itemCount ?? items.length) - 1)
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

    const handleCancelExecution = async () => {
        if (!runId) return
        if (!canExecuteRun) return

        setIsCancelingExecution(true)
        try {
            const updatedRun = await cancelExecute(runId)
            setRun(updatedRun)
            await refreshRunData()
        } catch (error) {
            console.error('Failed to cancel execution:', error)
        } finally {
            setIsCancelingExecution(false)
        }
    }

    // Pagination Component
    const renderPagination = () => {
        const totalPages = run?.itemCount
            ? Math.max(1, Math.ceil(run.itemCount / ITEMS_PER_PAGE))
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
                rightContent={run?.itemCount !== undefined ? (
                    <>
                        <span className="text-foreground/90">{run.itemCount.toLocaleString()}</span>
                        <span className="tempo-muted ml-1">recipients</span>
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
                                <Skeleton className="h-9 w-9" />
                                <Skeleton className="h-9 w-9" />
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
                        <Skeleton className="h-4 w-20 mb-8" />
                        <div className="relative mx-4 mt-8">
                            <div className="flex justify-between">
                                {[...Array(4)].map((_, i) => (
                                    <div key={i} className="flex flex-col items-center w-[120px] gap-2">
                                        <Skeleton className="h-3 w-3 rounded-full" />
                                        <Skeleton className="h-3 w-16" />
                                        <Skeleton className="h-3 w-24" />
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
                                        <TableHead className="w-[72px] h-10 tracking-wider text-[13px] tempo-muted tempo-mono whitespace-nowrap bg-background pl-4 border-t border-b border-[var(--tempo-border)] first:rounded-tl-xl">#</TableHead>
                                        <TableHead className="w-[64px] h-10 tracking-wider text-[13px] tempo-muted tempo-mono whitespace-nowrap bg-background border-t border-b border-[var(--tempo-border)]">Seq</TableHead>
                                        <TableHead className="w-[1%] h-10 tracking-wider text-[13px] tempo-muted tempo-mono whitespace-nowrap bg-background border-t border-b border-[var(--tempo-border)]">Recipient Address</TableHead>
                                        <TableHead className="w-[112px] h-10 tracking-wider text-right text-[13px] tempo-muted tempo-mono whitespace-nowrap bg-background border-t border-b border-[var(--tempo-border)]">Amount</TableHead>
                                        <TableHead className="w-[180px] h-10 tracking-wider text-[13px] tempo-muted tempo-mono whitespace-nowrap bg-background border-t border-b border-[var(--tempo-border)]">Reference</TableHead>
                                        <TableHead className="h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-b border-[var(--tempo-border)]">Note</TableHead>
                                        <TableHead className="w-[130px] h-10 pr-4 tracking-wider text-right text-[13px] tempo-muted tempo-mono bg-background border-t border-b border-[var(--tempo-border)] last:rounded-tr-xl">Actions</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {[...Array(5)].map((_, i) => (
                                        <TableRow key={i} className="h-12 hover:bg-transparent">
                                            <TableCell className="w-[72px] pl-4 border-b border-[var(--tempo-border)]">
                                                <Skeleton className="h-3 w-4" />
                                            </TableCell>
                                            <TableCell className="w-[64px] border-b border-[var(--tempo-border)]">
                                                <Skeleton className="h-3 w-4" />
                                            </TableCell>
                                            <TableCell className="w-[1%] border-b border-[var(--tempo-border)]">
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
                            <h1 className="tempo-text-card-title">Run Detail</h1>
                            <div className="text-[13px] text-muted-foreground font-mono">{run.id}</div>
                        </div>

                        <div className="flex items-center gap-3">
                            {/* Secondary Actions */}
                            <div className="flex items-center gap-2 mr-2">
                                {shouldShowRefresh && (
                                    <div className="flex items-center gap-2">
                                        <span className="text-[11px] tempo-muted hidden sm:inline-block tabular-nums w-28 text-right">
                                            Auto refresh in {refreshCountdown}s
                                        </span>
                                        <Button
                                            variant="outline"
                                            size="icon"
                                            onClick={handleRefresh}
                                            disabled={isRefreshing}
                                            className="h-8 w-8 tempo-btn-secondary cursor-pointer"
                                            title="Refresh status"
                                        >
                                            <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                                        </Button>
                                    </div>
                                )}
                                <Button
                                    variant="default"
                                    onClick={() => setIsExportModalOpen(true)}
                                    title="Export run statement PDF"
                                    className="tempo-btn-primary cursor-pointer"
                                >
                                    <Download className="h-4 w-4 mr-2" />
                                    Export
                                </Button>
                            </div>

                            {/* Primary Actions */}
                            <div className="flex items-center gap-2">
                                {canReinspect && (
                                    <Button
                                        variant="outline"
                                        onClick={handleReinspectRun}
                                        disabled={isItemsLocked || isReinspecting}
                                        className="tempo-btn-secondary cursor-pointer"
                                    >
                                        {isReinspecting ? "Reinspecting..." : "Reinspect"}
                                    </Button>
                                )}

                                {canReexecute && (
                                    <Button
                                        variant="default"
                                        onClick={() => {
                                            handleOpenWizard('fresh')
                                        }}
                                        disabled={!canOpenWizard || isPreparingExecution || isRunsQuotaReached}
                                        title={
                                            isRunsQuotaReached
                                                ? runsQuotaHint
                                                : !canOpenWizard
                                                    ? "Resolve pending actions to proceed"
                                                    : "Re-run this payroll"
                                        }
                                        className="tempo-btn-primary cursor-pointer"
                                    >
                                        Execute Again
                                    </Button>
                                )}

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
                                            <>
                                                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                                Marking ready...
                                            </>
                                        ) : (
                                            "Mark Ready"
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
                                                {isCancelingReady ? "Canceling..." : "Cancel Ready"}
                                            </Button>
                                        )}
                                        <Button
                                            variant="default"
                                            onClick={() => {
                                                handleOpenWizard('fresh')
                                            }}
                                            disabled={!canOpenWizard || isExecutionInProgress || isRunsQuotaReached}
                                            title={
                                                isRunsQuotaReached
                                                    ? runsQuotaHint
                                                    : !canOpenWizard
                                                        ? "Add items and save changes to execute"
                                                        : "Start payroll execution"
                                            }
                                            className="tempo-btn-primary cursor-pointer"
                                        >
                                            {isExecutionInProgress ? (
                                                <>
                                                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                                    Executing...
                                                </>
                                            ) : (
                                                "Execute"
                                            )}
                                        </Button>
                                    </>
                                )}

                                {canContinue && (
                                    <>
                                        {canCancel && (
                                            <Button
                                                variant="outline"
                                                onClick={handleCancelExecution}
                                                disabled={isCancelingExecution}
                                                title="Stop the current execution process"
                                                className="tempo-btn-secondary cursor-pointer"
                                            >
                                                {isCancelingExecution ? "Stopping..." : "Stop Execution"}
                                            </Button>
                                        )}
                                        <Button
                                            variant="default"
                                            onClick={() => {
                                                handleOpenWizard('resume')
                                            }}
                                            disabled={!canOpenWizard || isPreparingExecution}
                                            title={!canOpenWizard ? "Resolve pending states to continue" : "Resume execution"}
                                            className="tempo-btn-primary cursor-pointer"
                                        >
                                            {isPreparingExecution ? (
                                                <>
                                                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                                    Resuming...
                                                </>
                                            ) : (
                                                "Continue"
                                            )}
                                        </Button>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Flat Grid Layout - De-containerized */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-8 -mx-4 py-4 px-4 tempo-t-border rounded-t-xl">
                    {/* Col 1: Overview */}
                    <div className="space-y-5">
                        <h3 className="text-[13px] font-semibold text-foreground tempo-mono select-none">Overview</h3>
                        <div className="space-y-4">
                            <div>
                                <div className="text-[11px] tempo-muted uppercase tracking-wider mb-1">Period</div>
                                <div className="text-[13px] font-medium">{run.period}</div>
                            </div>
                            <div>
                                <div className="text-[11px] tempo-muted uppercase tracking-wider mb-1">Purpose</div>
                                <div className="text-[13px] font-medium uppercase">{run.purpose}</div>
                            </div>
                            <div>
                                <div className="text-[11px] tempo-muted uppercase tracking-wider mb-1">Organization</div>
                                <div className="text-[13px] font-medium">{organizations?.find(org => org.id === run.orgId)?.name || '—'}</div>
                            </div>
                        </div>
                    </div>

                    {/* Col 2: Financials */}
                    <div className="space-y-5">
                        <h3 className="text-[13px] font-semibold text-foreground tempo-mono select-none">Financials</h3>
                        <div className="space-y-4">
                            <div>
                                <div className="text-[11px] tempo-muted uppercase tracking-wider mb-1">Amount</div>
                                <div className="text-2xl font-medium tempo-numeric tracking-tight flex items-baseline gap-1.5 text-foreground/90">
                                    {run.totalAmount ? formatUnits(BigInt(run.totalAmount), run.tokenDecimals) : '0'}
                                    <span className="text-[13px] tempo-muted font-normal">{run.tokenSymbol}</span>
                                </div>
                            </div>
                            <div>
                                <div className="text-[11px] tempo-muted uppercase tracking-wider mb-1">Recipients</div>
                                <div className="text-[13px] font-medium">{run.itemCount}
                                    {/* <span className="tempo-muted font-normal">Recipients{run.itemCount !== 1 ? 's' : ''}</span> */}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Col 3: Payment Method */}
                    <div className="space-y-5">
                        <h3 className="text-[13px] font-semibold text-foreground tempo-mono select-none">Payment Method</h3>
                        <div className="space-y-4">
                            <div>
                                <div className="text-[11px] tempo-muted uppercase tracking-wider mb-1">Chain</div>
                                <div className="text-[13px] font-medium">{chainLabelById[run.chainId] ?? `Chain ${run.chainId}`}</div>
                            </div>
                            <div>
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
                            <div>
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
                                <div className="text-2xl font-bold uppercase tracking-tight italic tempo-mono">{run.status}</div>
                                <div className="flex items-center gap-2 mt-2">
                                    <div className={`w-2 h-2 rounded-full ${isRefreshing ? 'bg-yellow-400' : 'bg-green-500 animate-pulse'}`} />
                                    <span className="text-[11px] tempo-muted font-medium uppercase tracking-wider">
                                        {isRefreshing ? 'Syncing' : 'Live'}
                                    </span>
                                </div>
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

                {/* Execution Options */}
                <div className="-mx-4 py-4 px-4 tempo-t-border rounded-t-xl">
                    <h2 className="text-[13px] font-semibold text-foreground tempo-mono">Execution Options</h2>
                    <div className="mt-4 pt-1 flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-4">
                            <div className="text-[11px] tempo-muted uppercase tracking-wider">Scheduled Transactions</div>
                            <Switch
                                checked={useScheduledTx}
                                onCheckedChange={(checked) => setUseScheduledTx(checked)}
                                disabled={!canToggleExecutionOptionsByRole || !canUseScheduledTxCapability}
                                aria-label="Toggle scheduled transactions"
                            />
                        </div>
                        {useScheduledTx ? (
                            <div className="mt-1 pt-2">
                                <div className="flex justify-end">
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 w-fit">
                                        <div>
                                            <div className="text-[8px] tempo-muted/80 uppercase tracking-[0.14em] tempo-mono">Execute After</div>
                                            <Input
                                                type="datetime-local"
                                                value={scheduledValidAfterInput}
                                                onChange={(event) => setScheduledValidAfterInput(event.target.value)}
                                                className="tempo-datetime-compact w-[210px] h-6 mt-1 !text-[11px] md:!text-[11px] tempo-mono shadow-none bg-transparent border-0 rounded-none px-0 focus-visible:ring-0 focus-visible:outline-none"
                                                disabled={!canToggleExecutionOptionsByRole || !canUseScheduledTxCapability}
                                            />
                                        </div>
                                        <div>
                                            <div className="text-[8px] tempo-muted/80 uppercase tracking-[0.14em] tempo-mono">Expire At</div>
                                            <Input
                                                type="datetime-local"
                                                value={scheduledValidBeforeInput}
                                                onChange={(event) => setScheduledValidBeforeInput(event.target.value)}
                                                className="tempo-datetime-compact w-[210px] h-6 mt-1 !text-[11px] md:!text-[11px] tempo-mono shadow-none bg-transparent border-0 rounded-none px-0 focus-visible:ring-0 focus-visible:outline-none"
                                                disabled={!canToggleExecutionOptionsByRole || !canUseScheduledTxCapability}
                                            />
                                        </div>
                                    </div>
                                </div>
                                <div className="mt-1 text-right text-[10px] tempo-muted">
                                    Local time: {localTimezoneLabel}
                                </div>
                                {scheduledWindowError ? (
                                    <div className="mt-1 text-right text-[10px] text-destructive">{scheduledWindowError}</div>
                                ) : null}
                            </div>
                        ) : null}
                        <div className="flex items-center justify-between gap-4">
                            <div className="text-[11px] tempo-muted uppercase tracking-wider">Concurrent Transactions</div>
                            <Switch
                                checked={useConcurrentTx}
                                onCheckedChange={(checked) => setUseConcurrentTx(checked)}
                                disabled={!canToggleExecutionOptionsByRole || !canUseConcurrentTxCapability}
                                aria-label="Toggle concurrent transactions"
                            />
                        </div>
                        <div className="flex items-center justify-between gap-4">
                            <div className="text-[11px] tempo-muted uppercase tracking-wider">Use Access Key</div>
                            <Switch
                                checked={useAccessKey}
                                onCheckedChange={(checked) => setUseAccessKey(checked)}
                                disabled={!canToggleUseAccessKey || isAccessKeyLoading}
                                aria-label="Toggle use access key"
                            />
                        </div>
                        <div className="flex items-center justify-between gap-4">
                            <div className="text-[11px] tempo-muted uppercase tracking-wider">Use Custom Fee Token</div>
                            <Switch
                                checked={useCustomFeeToken}
                                onCheckedChange={(checked) => setUseCustomFeeToken(checked)}
                                disabled={!canToggleExecutionOptionsByRole || !canUseCustomFeeTokenCapability}
                                aria-label="Toggle custom fee token"
                            />
                        </div>
                    </div>
                </div>

                {/* Timeline */}
                <div className="-mx-4 py-4 px-4 tempo-t-border rounded-t-xl">
                    <h2 className="text-[13px] font-semibold text-foreground tempo-mono">Timeline</h2>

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
                            [PayrollRunStatus.EXECUTING]: 'Executing',
                            [PayrollRunStatus.SUBMITTED]: 'Submitted',
                            [PayrollRunStatus.SETTLED]: 'Settled',
                        }

                        const orderedLogs = [...timelineLogs]
                            .filter((log) => Boolean(log.at))
                            .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime())

                        const statusSet = new Set(steps)
                        const statusEvents: Array<{ status: PayrollRunStatus; at: string }> = []

                        orderedLogs.forEach((log) => {
                            if (log.type === 'run_created') {
                                statusEvents.push({ status: PayrollRunStatus.DRAFT, at: log.at })
                            }
                            if (log.toStatus && statusSet.has(log.toStatus)) {
                                statusEvents.push({ status: log.toStatus, at: log.at })
                            }
                        })

                        const failedLog = [...orderedLogs]
                            .reverse()
                            .find((log) => log.toStatus === PayrollRunStatus.FAILED)
                        const failedFromStatus = failedLog?.fromStatus
                        const failedFromIndex = failedFromStatus ? steps.indexOf(failedFromStatus) : -1

                        const targetStatus = run.status === PayrollRunStatus.FAILED
                            ? (failedFromStatus ?? PayrollRunStatus.EXECUTING)
                            : run.status

                        const targetEventIndex = (() => {
                            for (let i = statusEvents.length - 1; i >= 0; i -= 1) {
                                if (statusEvents[i]?.status === targetStatus) {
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

                        const currentIndex = steps.indexOf(run.status)

                        const progressIndex = run.status === PayrollRunStatus.FAILED
                            ? (failedFromIndex !== -1 ? failedFromIndex : steps.indexOf(PayrollRunStatus.EXECUTING))
                            : currentIndex

                        // Calculate progress percentage for the line width
                        const totalSegments = steps.length - 1
                        const progressPercent = Math.max(0, Math.min((progressIndex / totalSegments) * 100, 100))

                        return (
                            <div className="relative mx-4 mt-8">
                                {/* Lines */}
                                <div className="absolute top-[5px] left-[60px] right-[60px] h-0.5 z-0" aria-hidden="true">
                                    <div className="absolute top-0 bottom-0 bg-muted w-full" />
                                    <div
                                        className={`absolute top-0 bottom-0 transition-all duration-500 ${run.status === PayrollRunStatus.FAILED ? 'bg-destructive/50' : 'bg-primary'}`}
                                        style={{
                                            width: `${progressPercent}%`
                                        }}
                                    />
                                </div>

                                {/* Steps */}
                                <div className="relative z-10 flex justify-between">
                                    {steps.map((step, index) => {
                                        const isReached = index <= progressIndex
                                        const isCurrent = index === progressIndex
                                        const isFailedExecution = run.status === PayrollRunStatus.FAILED
                                            && failedFromStatus === PayrollRunStatus.EXECUTING
                                            && step === PayrollRunStatus.EXECUTING

                                        // Determine node state colors
                                        let nodeColorClass = 'border-muted-foreground/30 bg-background'
                                        let ringClass = ''

                                        if (isFailedExecution) {
                                            nodeColorClass = 'border-destructive bg-destructive'
                                            if (isCurrent) ringClass = 'ring-4 ring-destructive/20'
                                        } else if (isReached) {
                                            nodeColorClass = 'border-primary bg-primary'
                                            if (isCurrent) ringClass = 'ring-4 ring-primary/20'
                                        }

                                        const time = getTime(step)

                                        return (
                                            <div key={step} className="flex flex-col items-center w-[120px] relative group">
                                                {/* Node */}
                                                <div
                                                    className={`w-3 h-3 rounded-full border-2 z-20 transition-all duration-300 ${nodeColorClass} ${ringClass}`}
                                                />

                                                {/* Label */}
                                                <div className={`mt-3 text-[13px] font-medium tempo-mono transition-colors duration-300 ${isReached ? (isFailedExecution ? 'text-destructive' : 'text-foreground') : 'text-muted-foreground'}`}>
                                                    {labels[step]}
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
                            <p className="text-[13px] tempo-muted">
                                Manage recipient addresses and amounts for this run.
                            </p>
                            <p className="text-[13px] tempo-muted">
                                Plan limit: up to {maxItemsPerRunText} items per run.
                            </p>
                        </div>
                        <div className="flex items-center gap-2">
                            {canDraftRun && !isItemsLocked && items.length > 0 && (
                                <ClearItemsModal
                                    isOpen={isClearItemsDialogOpen}
                                    onOpenChange={setIsClearItemsDialogOpen}
                                    onConfirm={handleClearItems}
                                    isClearing={isClearingItems}
                                    isExecutionInProgress={isExecutionInProgress}
                                />
                            )}

                            {canDraftRun && !isItemsLocked && (
                                <>
                                    <Button
                                        onClick={handleOpenAddItemModal}
                                        disabled={isExecutionInProgress || isItemMutating || isAddItemModalOpen || isEditItemModalOpen || isRemoveItemModalOpen}
                                        variant="default"
                                        size="sm"
                                        className="tempo-btn-primary cursor-pointer"
                                    >
                                        Add Item
                                    </Button>
                                    <Button
                                        onClick={() => setIsImportModalOpen(true)}
                                        disabled={isFreePlan || isExecutionInProgress || isItemMutating || isAddItemModalOpen || isEditItemModalOpen || isRemoveItemModalOpen}
                                        title={isFreePlan ? "Import CSV is available on Pro / Unlimited" : undefined}
                                        variant="outline"
                                        size="sm"
                                        className="tempo-btn-secondary cursor-pointer"
                                    >

                                        Import CSV
                                    </Button>
                                </>
                            )}
                        </div>
                    </div>

                    <div className="-mx-4">
                        <Table className="border-separate border-spacing-0">
                            <TableHeader className="[&_tr]:border-none">
                                <TableRow className="hover:bg-transparent border-none">
                                    <TableHead className="w-[72px] h-10 tracking-wider text-[13px] tempo-muted tempo-mono whitespace-nowrap bg-background pl-4 border-t border-[var(--tempo-border)] first:rounded-tl-xl">#</TableHead>
                                    <TableHead className="w-[64px] h-10 tracking-wider text-[13px] tempo-muted tempo-mono whitespace-nowrap bg-background border-t border-[var(--tempo-border)]">Seq</TableHead>
                                    <TableHead className="w-[1%] h-10 tracking-wider text-[13px] tempo-muted tempo-mono whitespace-nowrap bg-background border-t border-[var(--tempo-border)]">Recipient Address</TableHead>
                                    <TableHead className="w-[112px] h-10 tracking-wider text-right text-[13px] tempo-muted tempo-mono whitespace-nowrap bg-background border-t border-[var(--tempo-border)]">Amount</TableHead>
                                    <TableHead className="w-[180px] h-10 tracking-wider text-[13px] tempo-muted tempo-mono whitespace-nowrap bg-background border-t border-[var(--tempo-border)]">Reference</TableHead>
                                    <TableHead className="h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Note</TableHead>
                                    <TableHead className="w-[130px] h-10 pr-4 tracking-wider text-right text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] last:rounded-tr-xl">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {/* Empty State Row */}
                                {items.length === 0 && (
                                    <TableRow className="h-12 hover:bg-transparent ">
                                        <TableCell colSpan={7} className="text-[13px] pl-4 text-muted-foreground border-t border-[var(--tempo-border)] first:rounded-tl-xl last:rounded-tr-xl">
                                            No recipients yet. Import a CSV or add recipients manually.
                                        </TableCell>
                                    </TableRow>
                                )}

                                {/* Existing items */}
                                {items.map((item, index) => (
                                    <TableRow key={item.id} className="h-12 hover:bg-muted/50">
                                        <TableCell className={`w-[72px] font-mono text-muted-foreground text-[13px] pl-4 ${index === 0 ? "border-t border-b first:rounded-tl-xl" : "border-b"} border-[var(--tempo-border)] tempo-divider-dashed`}>
                                            <span className="inline-block whitespace-nowrap">{item.itemIndex}</span>
                                        </TableCell>
                                        <TableCell className={`w-[64px] font-mono text-muted-foreground text-[13px] ${index === 0 ? "border-t border-b" : "border-b"} border-[var(--tempo-border)] tempo-divider-dashed`}>
                                            <span className="inline-block whitespace-nowrap">{item.txSequence}</span>
                                        </TableCell>
                                        <TableCell className={`w-[1%] whitespace-nowrap ${index === 0 ? "border-t border-b" : "border-b"} border-[var(--tempo-border)] tempo-divider-dashed`}>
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
                                            ) : (
                                                <div className="flex justify-end items-center gap-4">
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
                                ))}
                            </TableBody>
                        </Table>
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
            </div>

            {/* Import Modal */}
            <ImportModal
                runId={runId}
                isOpen={isImportModalOpen}
                onClose={() => setIsImportModalOpen(false)}
                onSuccess={handleImportSuccess}
            />

            <ExecuteWizardModal
                open={isExecutionModalOpen && !!executionWalletAddress && !!executionFeeTokenAddress}
                onOpenChange={(open) => {
                    setIsExecutionModalOpen(open)
                    if (!open) setExecutionItems([])
                }}
                wizardMode={wizardMode}
                runId={runId}
                runStatus={run?.status as PayrollRunStatus}
                runWalletAddress={executionWalletAddress as Address}
                runTokenAddress={run?.tokenAddress as Address}
                runFeeTokenAddress={executionFeeTokenAddress as Address}
                useScheduledTx={useScheduledTx}
                onUseScheduledTxChange={setUseScheduledTx}
                canUseScheduledTxCapability={canUseScheduledTxCapability}
                scheduledValidAfterInput={scheduledValidAfterInput}
                onScheduledValidAfterInputChange={setScheduledValidAfterInput}
                scheduledValidBeforeInput={scheduledValidBeforeInput}
                onScheduledValidBeforeInputChange={setScheduledValidBeforeInput}
                scheduledWindowError={scheduledWindowError}
                localTimezoneLabel={localTimezoneLabel}
                useConcurrentTx={useConcurrentTx}
                onUseConcurrentTxChange={setUseConcurrentTx}
                canUseConcurrentTxCapability={canUseConcurrentTxCapability}
                useAccessKey={useAccessKey}
                onUseAccessKeyChange={setUseAccessKey}
                canToggleUseAccessKey={canToggleUseAccessKey}
                isAccessKeyLoading={isAccessKeyLoading}
                useCustomFeeToken={useCustomFeeToken}
                onUseCustomFeeTokenChange={setUseCustomFeeToken}
                canUseCustomFeeTokenCapability={canUseCustomFeeTokenCapability}
                canToggleExecutionOptionsByRole={canToggleExecutionOptionsByRole}
                scheduled={useScheduledTx}
                validAfter={scheduledValidAfterSec}
                validBefore={scheduledValidBeforeSec}
                items={executionItems.length > 0 ? executionItems : items}
                refreshRun={refreshRunData}
            />

        </Layout>
    )
}
