"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { Layout } from "@/components/layout/layout"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ExecuteWizardModal } from "@/components/execute/execute-wizard-modal"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Input } from "@/components/ui/input"
import {
    getRun,
    getRunTimeline,
    listItems,
    fetchAllItems,
    patchRunEditSession,
    cancelExecute,
    submitReinspect,
    clearDraftItems,
    PayrollRunStatus,
    markRunReady,
    startRunEditSession,
    getRunEditSessionPage,
    commitRunEditSession,
    cancelRunEditSession,
} from "@/lib/api/runs"
import type {
    BatchCreateItemPayload,
    BatchUpdateItemPayload,
    Run,
    Item,
    CreateItemPayload,
    RunTimelineLog,
    DraftEditItem,
} from "@/lib/api/runs"
import { useAuth } from "@/components/auth/auth-provider"
import { useOrgStore } from "@/stores/use-org-store"
import { useBillingStore } from "@/stores/use-billing-store"
import { ImportModal } from "@/components/items/import-modal"
import { ClearItemsModal } from "@/components/items/clear-items-modal"
import { PaginationSimple } from "@/components/ui/pagination-simple"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { RefreshCw, Download, Plus, Trash2, Save, X, Loader2 } from "lucide-react"
import { CopyButton } from "@/components/common/copy-button"
import { Address, formatUnits, getAddress, parseUnits } from "viem"
import { chainLabelById } from "@/constants/chains"


export default function RunDetailPage() {
    const router = useRouter()
    const params = useParams()
    const runId = params.runId as string
    const { currentOrgId, organizations } = useOrgStore()
    const { billingSnapshot, billingLoaded } = useBillingStore()

    const activeOrgIdRef = useRef<string | undefined>(undefined)
    useAuth()
    const [run, setRun] = useState<Run | null>(null)
    const [items, setItems] = useState<Item[]>([])
    const [timelineLogs, setTimelineLogs] = useState<RunTimelineLog[]>([])
    const [loading, setLoading] = useState(true)
    const [isItemsLoading, setIsItemsLoading] = useState(false)
    const [isEnteringEditMode, setIsEnteringEditMode] = useState(false)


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
    const refreshCooldownRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    // Edit mode state
    const [isEditMode, setIsEditMode] = useState(false)
    type StagingItem = CreateItemPayload & { id?: string; rowVersion?: number }
    const [stagingItems, setStagingItems] = useState<StagingItem[]>([])
    const [editBaseItems, setEditBaseItems] = useState<Item[]>([])
    const [editSessionId, setEditSessionId] = useState<string | null>(null)
    const [editModeTotalItems, setEditModeTotalItems] = useState(0)
    const [editModeTotalPages, setEditModeTotalPages] = useState(1)
    const [isEditPageLoading, setIsEditPageLoading] = useState(false)
    const [isSaving, setIsSaving] = useState(false)
    const [validationErrors, setValidationErrors] = useState<Record<string, string>>({})
    const [isEditPageSwitchDialogOpen, setIsEditPageSwitchDialogOpen] = useState(false)
    const [pendingEditPage, setPendingEditPage] = useState<number | null>(null)

    const [executionItems, setExecutionItems] = useState<Item[]>([])
    const [isPreparingExecution, setIsPreparingExecution] = useState(false)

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
    const [editModePage, setEditModePage] = useState(1)

    // const isPageLocked = isExecuting || isCancelingExecution || executionActionPending
    const isItemsLocked = run?.status !== PayrollRunStatus.DRAFT
    const shouldShowRefresh = run?.status === PayrollRunStatus.SUBMITTED
    const hasEverSubmitted = timelineLogs.some((log) => log.toStatus === PayrollRunStatus.SUBMITTED)
    const hasDraftToExecuting = timelineLogs.some((log) => (
        log.fromStatus === PayrollRunStatus.DRAFT
        && log.toStatus === PayrollRunStatus.EXECUTING
    ))
    const isExecutionInProgress = isPreparingExecution || isExecutionModalOpen

    const canOpenWizard = (run?.itemCount ?? items.length) > 0
        && !isEditMode
        && stagingItems.length === 0
        && !isImportModalOpen
        && !isClearItemsDialogOpen
        && !isClearingItems
        && !isExecutionInProgress
    const currentOrgRole = (organizations ?? []).find((org) => org.id === currentOrgId)?.role
    const canDraftRun = currentOrgRole === 'owner' || currentOrgRole === 'member'
    const canExecuteRun = currentOrgRole === 'owner' || currentOrgRole === 'executor'
    const hasDraftItems = (run?.itemCount ?? items.length) > 0
    const shouldShowMarkReady = run?.status === PayrollRunStatus.DRAFT
        && canDraftRun
    const canMarkReady = shouldShowMarkReady
        && hasDraftItems
        && !isEditMode
        && stagingItems.length === 0
        && !isImportModalOpen
        && !isClearItemsDialogOpen
        && !isClearingItems
        && !isExecutionInProgress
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

    useEffect(() => {
        if (activeOrgIdRef.current !== undefined && activeOrgIdRef.current !== currentOrgId) {
            router.replace("/runs")
            return
        }
        activeOrgIdRef.current = currentOrgId
    }, [currentOrgId, router])

    // 数据加载
    // Reset edit mode when runId or orgId changes
    useEffect(() => {
        setIsEditMode(false)
        setStagingItems([])
        setValidationErrors({})
        setViewModePage(1)
        setEditModePage(1)
        setEditSessionId(null)
        setEditModeTotalItems(0)
        setEditModeTotalPages(1)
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
        if (isEditMode) return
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
    }, [ITEMS_PER_PAGE, isEditMode, run?.itemCount, runId, viewModePage])

    const handleOpenWizard = async (mode: 'fresh' | 'resume') => {
        if (!runId) return
        if (isPreparingExecution) return
        if (!canExecuteRun) return
        if (!canOpenWizard) return
        if (mode === 'fresh' && isRunsQuotaReached) return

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

    const resetEditSessionState = useCallback(() => {
        setStagingItems([])
        setEditBaseItems([])
        setValidationErrors({})
        setIsEditMode(false)
        setEditSessionId(null)
        setEditModePage(1)
        setPendingEditPage(null)
        setIsEditPageSwitchDialogOpen(false)
        setEditModeTotalItems(0)
        setEditModeTotalPages(1)
    }, [])

    const isEditSessionStateError = (error: unknown): boolean => {
        const axiosMessage = (error as { response?: { data?: { message?: string } } })?.response?.data?.message
        const directMessage = (error as { message?: string })?.message
        const message = String(axiosMessage ?? directMessage ?? '')
        return (
            message.includes('conflict:edit_session_expired')
            || message.includes('conflict:invalid_edit_session_status')
        )
    }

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
    }, [runId, viewModePage])

    const handleEditSessionStateError = useCallback((error: unknown): boolean => {
        if (!isEditSessionStateError(error)) return false
        resetEditSessionState()
        void refreshRunData()
        return true
    }, [refreshRunData, resetEditSessionState])

    const handleEditModePageChange = (newPage: number) => {
        if (isEditPageLoading) return
        if (!isEditMode) {
            setEditModePage(newPage)
            return
        }
        if (newPage === editModePage) return

        if (!hasUnsavedChangesOnCurrentPage()) {
            if (!editSessionId) return
            loadEditSessionPage(editSessionId, newPage)
                .then(() => {
                    setEditModePage(newPage)
                })
                .catch((error) => {
                    if (handleEditSessionStateError(error)) return
                    console.error("Failed to switch edit page:", error)
                })
            return
        }

        setPendingEditPage(newPage)
        setIsEditPageSwitchDialogOpen(true)
    }

    useEffect(() => {
        if (!isEditMode) return

        if (editModePage > editModeTotalPages) {
            setEditModePage(editModeTotalPages)
        }
    }, [editModePage, editModeTotalPages, isEditMode])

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
        if (editSessionId) {
            try {
                await cancelRunEditSession(runId, editSessionId)
            } catch (error) {
                console.error("Failed to cancel edit session on import:", error)
            }
        }
        await refreshRunData()
        setStagingItems([])
        setEditBaseItems([])
        setValidationErrors({})
        setIsEditMode(false) // Exit edit mode if active
        setEditSessionId(null)
        setEditModePage(1)
        setEditModeTotalItems(0)
        setEditModeTotalPages(1)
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

    // Handle adding a new staging item
    const handleAddStagingItem = () => {
        if (isEditPageLoading) return
        setStagingItems(prev => [...prev, {
            payeeAddress: "",
            amount: "",
            reference: "",
            note: "",
        }])
    }

    // Handle input change for staging item
    const handleStagingItemChange = (index: number, field: keyof CreateItemPayload, value: string) => {
        if (isEditPageLoading) return
        setStagingItems(prev => {
            const newItems = [...prev]
            newItems[index] = {
                ...newItems[index],
                [field]: value
            }
            return newItems
        })

        // Clear validation error when field is edited
        if (validationErrors[`staging_${index}_${field}`]) {
            setValidationErrors(prev => {
                const newErrors = { ...prev }
                delete newErrors[`staging_${index}_${field}`]
                return newErrors
            })
        }
    }

    // Handle amount input change (human-readable string)
    const handleAmountChange = (index: number, value: string) => {
        handleStagingItemChange(index, "amount", value)
    }

    const mapDraftItemToStaging = useCallback((item: DraftEditItem): StagingItem => ({
        id: item.id,
        payeeAddress: item.payeeAddress,
        amount: run ? formatUnits(BigInt(item.amount), run.tokenDecimals) : "",
        reference: item.reference || "",
        note: item.note || "",
        rowVersion: item.rowVersion,
    }), [run])

    const loadEditSessionPage = useCallback(async (sessionId: string, page: number) => {
        if (!runId) return
        setIsEditPageLoading(true)
        try {
            const pageData = await getRunEditSessionPage(runId, {
                sessionId,
                page,
                limit: ITEMS_PER_PAGE,
            })

            const pageItemsAsItem: Item[] = pageData.items.map((item: DraftEditItem) => ({
                id: item.id,
                runId: item.runId,
                itemIndex: item.itemIndex,
                payeeAddress: item.payeeAddress,
                amount: item.amount,
                reference: item.reference || "",
                note: item.note || "",
                status: "draft",
                createdAt: item.createdAt,
                updatedAt: item.updatedAt,
            }))

            setEditBaseItems(pageItemsAsItem)
            setStagingItems(pageData.items.map(mapDraftItemToStaging))
            setEditModeTotalItems(pageData.total)
            setEditModeTotalPages(Math.max(1, pageData.totalPages))
        } catch (error) {
            if (handleEditSessionStateError(error)) {
                throw error
            }
            throw error
        } finally {
            setIsEditPageLoading(false)
        }
    }, [ITEMS_PER_PAGE, handleEditSessionStateError, mapDraftItemToStaging, runId])

    const buildCurrentPagePatch = useCallback(() => {
        const baseItems = editBaseItems
        const stagingPageItems = stagingItems

        const basePageIdSet = new Set(baseItems.map((item) => item.id))
        const stagingPageIdSet = new Set(stagingPageItems.filter((item) => item.id).map((item) => item.id as string))

        const toDeleteIds = baseItems
            .filter((item) => !stagingPageIdSet.has(item.id))
            .map((item) => item.id)

        const toCreate: BatchCreateItemPayload[] = stagingPageItems
            .filter((item) => !item.id)
            .map((item) => ({
                payeeAddress: item.payeeAddress,
                amount: item.amount,
                reference: item.reference,
                note: item.note,
            }))

        const toUpdate: (BatchUpdateItemPayload & { rowVersion?: number })[] = []

        stagingPageItems.forEach((stagingItem) => {
            if (!stagingItem.id || !basePageIdSet.has(stagingItem.id)) return

            const originalItem = baseItems.find((item) => item.id === stagingItem.id)
            if (!originalItem || !run) return

            const changes: Partial<CreateItemPayload> = {}
            let rowVersion: number | undefined
            let hasChanges = false

            if (stagingItem.payeeAddress !== originalItem.payeeAddress) {
                changes.payeeAddress = stagingItem.payeeAddress
                hasChanges = true
            }

            const originalAmount = originalItem.amount
                ? formatUnits(BigInt(originalItem.amount), run.tokenDecimals)
                : ""
            if (stagingItem.amount !== originalAmount) {
                changes.amount = stagingItem.amount
                hasChanges = true
            }

            if ((stagingItem.reference || "") !== (originalItem.reference || "")) {
                changes.reference = stagingItem.reference
                hasChanges = true
            }

            if ((stagingItem.note || "") !== (originalItem.note || "")) {
                changes.note = stagingItem.note
                hasChanges = true
            }

            if (hasChanges) {
                rowVersion = stagingItem.rowVersion
                toUpdate.push({
                    id: stagingItem.id,
                    ...(rowVersion !== undefined ? { rowVersion } : {}),
                    ...changes,
                })
            }
        })

        return { toCreate, toUpdate, toDeleteIds }
    }, [editBaseItems, run, stagingItems])

    const hasUnsavedChangesOnCurrentPage = useCallback(() => {
        const { toCreate, toUpdate, toDeleteIds } = buildCurrentPagePatch()
        return toCreate.length > 0 || toUpdate.length > 0 || toDeleteIds.length > 0
    }, [buildCurrentPagePatch])

    // Validate staging items
    const validateStagingItems = (): boolean => {
        const errors: Record<string, string> = {}

        stagingItems.forEach((item, index) => {

            if (!item.payeeAddress) {
                errors[`staging_${index}_payeeAddress`] = "Payee address is required"
            } else if (!/^0x[a-fA-F0-9]{40}$/.test(item.payeeAddress)) {
                errors[`staging_${index}_payeeAddress`] = "Invalid EVM address format"
            }

            if (!item.amount) {
                errors[`staging_${index}_amount`] = "Amount is required"
            } else if (!/^[0-9]+(\.[0-9]+)?$/.test(item.amount.trim())) {
                errors[`staging_${index}_amount`] = "Amount must be a positive number"
            } else if (run) {
                try {
                    parseUnits(item.amount.trim(), run.tokenDecimals)
                } catch {
                    errors[`staging_${index}_amount`] = `Amount precision exceeds token decimals (${run.tokenDecimals})`
                }
            }
        })

        setValidationErrors(errors)
        return Object.keys(errors).length === 0
    }

    // Handle removing a staging item
    const handleRemoveStagingItem = (index: number) => {
        if (isEditPageLoading) return
        setStagingItems(prev => prev.filter((_, i) => i !== index))
    }

    const applyCurrentPagePatch = useCallback(async () => {
        if (!runId || !editSessionId) return false
        const { toCreate, toUpdate, toDeleteIds } = buildCurrentPagePatch()
        if (toCreate.length === 0 && toUpdate.length === 0 && toDeleteIds.length === 0) {
            return false
        }

        const normalizedCreate = toCreate.map((item) => ({
            ...item,
            amount: run ? parseUnits(item.amount || "0", run.tokenDecimals).toString() : item.amount,
        }))

        const normalizedUpdate = toUpdate.map((item) => ({
            ...item,
            ...(item.amount !== undefined
                ? { amount: run ? parseUnits(item.amount || "0", run.tokenDecimals).toString() : item.amount }
                : {}),
        }))

        await patchRunEditSession(runId, {
            sessionId: editSessionId,
            create: normalizedCreate,
            update: normalizedUpdate,
            delete: toDeleteIds,
        })

        return true
    }, [buildCurrentPagePatch, editSessionId, run, runId])

    const handleEnterEditMode = async () => {
        if (!run) return
        if (!canDraftRun) return
        if (isItemsLocked) return

        setIsEnteringEditMode(true)
        try {
            const session = await startRunEditSession(runId)
            setEditSessionId(session.sessionId)
            await loadEditSessionPage(session.sessionId, 1)
            setIsEditMode(true)
            setEditModePage(1)
        } catch (error) {
            if (handleEditSessionStateError(error)) return
            console.error("Failed to start edit session:", error)
        } finally {
            setIsEnteringEditMode(false)
        }
    }

    const handleSaveItems = async () => {
        if (isItemsLocked || !editSessionId) return
        if (!validateStagingItems()) return

        setIsSaving(true)
        try {
            await applyCurrentPagePatch()
            await commitRunEditSession(runId, editSessionId)
            await refreshRunData()

            resetEditSessionState()
        } catch (error) {
            if (handleEditSessionStateError(error)) return
            console.error('Failed to save items:', error)
        } finally {
            setIsSaving(false)
        }
    }

    // Handle canceling edit mode
    const handleCancelEdit = async () => {
        if (editSessionId) {
            try {
                await cancelRunEditSession(runId, editSessionId)
            } catch (error) {
                console.error("Failed to cancel edit session:", error)
            }
        }

        setStagingItems([])
        setEditBaseItems([])
        setValidationErrors({})
        setIsEditMode(false)
        setEditModePage(1)
        setPendingEditPage(null)
        setIsEditPageSwitchDialogOpen(false)
        setEditSessionId(null)
        setEditModeTotalItems(0)
        setEditModeTotalPages(1)
    }

    const handleSaveCurrentPageAndSwitch = async () => {
        if (!runId || pendingEditPage === null || isSaving || !editSessionId) return
        if (!run) return
        if (!validateStagingItems()) return

        setIsSaving(true)
        try {
            await applyCurrentPagePatch()
            await loadEditSessionPage(editSessionId, pendingEditPage)
            setValidationErrors({})
            setEditModePage(pendingEditPage)
            setPendingEditPage(null)
            setIsEditPageSwitchDialogOpen(false)
        } catch (error) {
            if (handleEditSessionStateError(error)) return
            console.error("Failed to save current page before switch:", error)
        } finally {
            setIsSaving(false)
        }
    }

    const handleDiscardCurrentPageAndSwitch = () => {
        if (pendingEditPage === null || !editSessionId) return

        loadEditSessionPage(editSessionId, pendingEditPage)
            .then(() => {
                setValidationErrors({})
                setEditModePage(pendingEditPage)
                setPendingEditPage(null)
                setIsEditPageSwitchDialogOpen(false)
            })
            .catch((error) => {
                if (handleEditSessionStateError(error)) return
                console.error("Failed to switch page:", error)
            })
    }

    const handleCancelPageSwitch = () => {
        setPendingEditPage(null)
        setIsEditPageSwitchDialogOpen(false)
    }

    // Calculate items to display based on mode
    const editModeStartIndex = (editModePage - 1) * ITEMS_PER_PAGE
    const editModePageItems = stagingItems

    // Pagination Component
    const renderPagination = () => {
        if (isEditMode) {
            const totalPages = editModeTotalPages
            if (totalPages <= 1) return null

            return (
                <PaginationSimple
                    currentPage={editModePage}
                    totalPages={totalPages}
                    hasNext={editModePage < totalPages}
                    hasPrev={editModePage > 1}
                    onPageChange={handleEditModePageChange}
                    isLoading={isEditPageLoading}
                    rightContent={
                        <>
                            <span className="text-foreground/90">{editModeTotalItems.toLocaleString()}</span>
                            <span className="tempo-muted ml-1">recipients</span>
                        </>
                    }
                />
            )
        } else {
            // View Mode: Server-side pagination
            const totalPages = run?.itemCount
                ? Math.max(1, Math.ceil(run.itemCount / ITEMS_PER_PAGE))
                : undefined

            if (totalPages !== undefined) {
                if (totalPages <= 1) return null
            } else {
                // Without total count: show controls if we can go next/prev.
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
    }

    // 边界条件：未准备好
    if (!runId || !currentOrgId || loading) {
        return (
            <Layout>
                <div className="p-6">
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
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-8 -mx-6 p-6 tempo-t-border rounded-t-xl">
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
                    <div className="-mx-6 p-6 tempo-t-border rounded-t-xl">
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
                    <div className="space-y-4 -mx-6 p-6 tempo-t-border rounded-t-xl">
                        <div className="flex justify-between items-center">
                            <div className="space-y-1">
                                <Skeleton className="h-4 w-16" />
                                <Skeleton className="h-3 w-64" />
                            </div>
                            <div className="flex gap-2">
                                <Skeleton className="h-8 w-24" />
                                <Skeleton className="h-8 w-24" />
                            </div>
                        </div>
                        <div className="">
                            <Table className="border-separate border-spacing-0">
                                <TableHeader className="[&_tr]:border-none">
                                    <TableRow className="hover:bg-transparent border-none">
                                        <TableHead className="w-[72px] h-10 bg-background border-t border-b border-[var(--tempo-border)] first:rounded-tl-xl"><Skeleton className="h-3 w-6" /></TableHead>
                                        <TableHead className="h-10 bg-background border-t border-b border-[var(--tempo-border)] min-w-[300px]"><Skeleton className="h-3 w-24" /></TableHead>
                                        <TableHead className="w-[140px] h-10 bg-background border-t border-b border-[var(--tempo-border)]"><Skeleton className="h-3 w-16" /></TableHead>
                                        <TableHead className="w-[140px] h-10 bg-background border-t border-b border-[var(--tempo-border)]"><Skeleton className="h-3 w-16" /></TableHead>
                                        <TableHead className="h-10 bg-background border-t border-b border-[var(--tempo-border)] min-w-[200px] last:rounded-tr-xl"><Skeleton className="h-3 w-12" /></TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {[...Array(5)].map((_, i) => (
                                        <TableRow key={i} className="h-12 hover:bg-transparent">
                                            <TableCell className="w-[72px] border-b border-[var(--tempo-border)]">
                                                <Skeleton className="h-3 w-4" />
                                            </TableCell>
                                            <TableCell className="min-w-[300px] border-b border-[var(--tempo-border)]">
                                                <Skeleton className="h-3 w-48" />
                                            </TableCell>
                                            <TableCell className="w-[140px] border-b border-[var(--tempo-border)] tempo-divider-dashed">
                                                <Skeleton className="h-3 w-20" />
                                            </TableCell>
                                            <TableCell className="w-[140px] border-b border-[var(--tempo-border)] tempo-divider-dashed">
                                                <Skeleton className="h-3 w-24" />
                                            </TableCell>
                                            <TableCell className="min-w-[200px] border-b border-[var(--tempo-border)]">
                                                <Skeleton className="h-3 w-32" />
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
            <div className="pt-6 px-6">
                {/* Header & Actions */}
                <div className="flex flex-col gap-6 mb-6">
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
                                <Button variant="default" disabled title="Export report" className="tempo-btn-primary cursor-pointer">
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
                                                    ? "Resolve pending items or exit edit mode to proceed"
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
                <div className="grid grid-cols-1 md:grid-cols-4 gap-8 -mx-6 p-6 tempo-t-border rounded-t-xl">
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

                {/* Timeline */}
                <div className="-mx-6 p-6 tempo-t-border rounded-t-xl">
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
                <div className="-mx-6 pt-6 px-6 tempo-t-border rounded-t-xl">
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
                            {canDraftRun && !isItemsLocked && !isEditMode && items.length > 0 && (
                                <ClearItemsModal
                                    isOpen={isClearItemsDialogOpen}
                                    onOpenChange={setIsClearItemsDialogOpen}
                                    onConfirm={handleClearItems}
                                    isClearing={isClearingItems}
                                    isExecutionInProgress={isExecutionInProgress}
                                />
                            )}

                            {canDraftRun && !isItemsLocked && !isEditMode && (
                                <>
                                    <Button
                                        onClick={() => setIsImportModalOpen(true)}
                                        disabled={isEditMode || isExecutionInProgress}
                                        variant="outline"
                                        size="sm"
                                        className="tempo-btn-secondary cursor-pointer"
                                    >

                                        Import CSV
                                    </Button>
                                    <Button
                                        onClick={handleEnterEditMode}
                                        variant="default"
                                        size="sm"
                                        disabled={isEnteringEditMode || isExecutionInProgress}
                                        className="tempo-btn-primary cursor-pointer"
                                    >

                                        {isEnteringEditMode ? "Loading..." : "Edit / Add"}
                                    </Button>
                                </>
                            )}

                            {canDraftRun && isEditMode && (
                                <div className="flex items-center gap-2">
                                    <Button
                                        onClick={handleCancelEdit}
                                        variant="outline"
                                        size="sm"
                                        disabled={isSaving}
                                        className="tempo-btn-secondary cursor-pointer"
                                    >
                                        <X className="w-4 h-4 mr-2" />
                                        Cancel
                                    </Button>
                                    <Button
                                        onClick={handleSaveItems}
                                        disabled={isSaving}
                                        variant="default"
                                        size="sm"
                                        className="tempo-btn-primary cursor-pointer min-w-[140px]"
                                    >
                                        {isSaving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
                                        {isSaving ? "Saving..." : "Save Changes"}
                                    </Button>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="-mx-6">
                        <Table className="border-separate border-spacing-0">
                            <TableHeader className="[&_tr]:border-none">
                                <TableRow className="hover:bg-transparent border-none">
                                    <TableHead className="w-[72px] h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background pl-6 border-t border-[var(--tempo-border)] first:rounded-tl-xl">#</TableHead>
                                    <TableHead className="h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] min-w-[300px]">Recipient Address</TableHead>
                                    <TableHead className="w-[140px] h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Amount</TableHead>
                                    <TableHead className="w-[140px] h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Reference</TableHead>
                                    <TableHead className="h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] min-w-[200px] last:rounded-tr-xl">Note</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {/* Empty State Row */}
                                {!isEditMode && items.length === 0 && stagingItems.length === 0 && (
                                    <TableRow className="h-12 hover:bg-transparent">
                                        <TableCell colSpan={5} className="pl-6 text-[13px] text-muted-foreground border-t border-b border-[var(--tempo-border)] first:rounded-tl-xl last:rounded-tr-xl">
                                            No recipients yet. Import a CSV or add recipients manually.
                                        </TableCell>
                                    </TableRow>
                                )}

                                {/* Existing items */}
                                {!isEditMode && items.map((item, index) => (
                                    <TableRow key={item.id} className="h-12 hover:bg-muted/50">
                                        <TableCell className={`w-[72px] font-mono text-muted-foreground text-[13px] pl-6 ${index === 0 ? "border-t border-b first:rounded-tl-xl" : "border-b"} border-[var(--tempo-border)] tempo-divider-dashed`}>
                                            {item.itemIndex}
                                        </TableCell>
                                        <TableCell className={`min-w-[300px] ${index === 0 ? "border-t border-b" : "border-b"} border-[var(--tempo-border)] tempo-divider-dashed`}>
                                            <div className="flex items-center gap-2 text-[13px] font-mono text-foreground/80">
                                                <span>{formatAddressFull(item.payeeAddress)}</span>
                                                <CopyButton
                                                    value={item.payeeAddress}
                                                    className="h-4 w-4 -ml-1"
                                                    iconClassName="h-2.5 w-2.5"
                                                    title="Copy recipient address"
                                                    ariaLabel="Copy recipient address"
                                                />
                                            </div>
                                        </TableCell>
                                        <TableCell className={`font-mono w-[140px] tempo-numeric text-[13px] text-foreground ${index === 0 ? "border-t border-b" : "border-b"} border-[var(--tempo-border)] tempo-divider-dashed`}>
                                            {`${formatUnits(BigInt(item.amount ?? 0), run.tokenDecimals)}`}
                                        </TableCell>
                                        <TableCell className={`w-[140px] ${index === 0 ? "border-t border-b" : "border-b"} border-[var(--tempo-border)] tempo-divider-dashed`}>
                                            <div className="text-[13px] text-muted-foreground font-medium">{item.reference || "—"}</div>
                                        </TableCell>
                                        <TableCell className={`min-w-[200px] ${index === 0 ? "border-t border-b last:rounded-tr-xl" : "border-b"} border-[var(--tempo-border)] tempo-divider-dashed`}>
                                            <div className="text-[13px] text-muted-foreground">{item.note || "—"}</div>
                                        </TableCell>
                                        {/* <TableCell className="flex-1 min-w-[200px] border-b border-[var(--tempo-border)]">
                                                <div className="flex items-center gap-2">
                                                    <div className="text-[13px] font-mono text-muted-foreground">
                                                        {item.memo ? formatMemo(item.memo) : "—"}
                                                    </div>
                                                    {item.memo && (
                                                        <Button
                                                            variant="ghost"
                                                            size="icon"
                                                            onClick={() => navigator.clipboard.writeText(item.memo!)}
                                                            className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                                                            title="Copy Memo"
                                                        >
                                                            <span className="sr-only">Copy</span>
                                                            <Copy className="w-3 h-3" />
                                                        </Button>
                                                    )}
                                                </div>
                                            </TableCell>
                                            <TableCell className="w-[120px] border-b border-[var(--tempo-border)]">
                                                <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium uppercase tracking-wide
                                                    ${item.status === 'pending' ? 'bg-secondary text-secondary-foreground' : ''}
                                                    ${item.status === 'success' ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : ''}
                                                    ${item.status === 'failed' ? 'bg-destructive/10 text-destructive' : ''}
                                                `}>
                                                    {item.status}
                                                </span>
                                            </TableCell> */}
                                    </TableRow>
                                ))}

                                {/* Staging items */}
                                {isEditMode && editModePageItems.map((item, index) => {
                                    const globalIndex = editModeStartIndex + index
                                    const errorPayeeKey = `staging_${index}_payeeAddress`
                                    const errorAmountKey = `staging_${index}_amount`
                                    const errorReferenceKey = `staging_${index}_reference`
                                    return (
                                        <TableRow key={`staging-${globalIndex}`} className="bg-muted/30">
                                            <TableCell className="w-[72px] font-mono text-muted-foreground pl-6 border-b border-[var(--tempo-border)] tempo-divider-dashed">
                                                {globalIndex + 1}
                                            </TableCell>
                                            <TableCell className="min-w-[300px] border-b border-[var(--tempo-border)] tempo-divider-dashed">
                                                <div className="space-y-1">
                                                    <Input
                                                        value={item.payeeAddress}
                                                        onChange={(e) => handleStagingItemChange(index, "payeeAddress", e.target.value)}
                                                        placeholder="0x..."
                                                        className={`h-8 font-mono text-[13px] ${validationErrors[errorPayeeKey] ? "border-destructive focus-visible:ring-destructive" : ""}`}
                                                        disabled={isEditPageLoading}
                                                    />
                                                    {validationErrors[errorPayeeKey] && (
                                                        <p className="text-[10px] text-destructive">{validationErrors[errorPayeeKey]}</p>
                                                    )}
                                                </div>
                                            </TableCell>
                                            <TableCell className="w-[140px] border-b border-[var(--tempo-border)] tempo-divider-dashed">
                                                <div className="space-y-1">
                                                    <Input
                                                        value={item.amount || ""}
                                                        onChange={(e) => handleAmountChange(index, e.target.value)}
                                                        placeholder="Amount"
                                                        className={`h-8 text-[13px] font-mono ${validationErrors[errorAmountKey] ? "border-destructive focus-visible:ring-destructive" : ""}`}
                                                        disabled={isEditPageLoading}
                                                    />
                                                </div>
                                            </TableCell>
                                            <TableCell className="w-[140px] border-b border-[var(--tempo-border)] tempo-divider-dashed">
                                                <div className="space-y-1">
                                                    <Input
                                                        value={item.reference || ""}
                                                        onChange={(e) => handleStagingItemChange(index, "reference", e.target.value)}
                                                        placeholder="Reference"
                                                        className={`h-8 font-mono text-[13px] ${validationErrors[errorReferenceKey] ? "border-destructive focus-visible:ring-destructive" : ""}`}
                                                        disabled={isEditPageLoading}
                                                    />
                                                </div>
                                            </TableCell>
                                            <TableCell className="min-w-[200px] border-b border-[var(--tempo-border)] tempo-divider-dashed">
                                                <div className="flex gap-2">
                                                    <Input
                                                        value={item.note || ""}
                                                        onChange={(e) => handleStagingItemChange(index, "note", e.target.value)}
                                                        placeholder="Note"
                                                        className="h-8 text-[13px]"
                                                        disabled={isEditPageLoading}
                                                    />
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        onClick={() => handleRemoveStagingItem(index)}
                                                        className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive cursor-pointer"
                                                        disabled={isEditPageLoading}
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </Button>
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    )
                                })}

                                {isEditMode && (
                                    <TableRow className="bg-muted/50 hover:bg-muted/50">
                                        <TableCell colSpan={5} className="p-2 border-t border-dashed border-[var(--tempo-border)]">
                                            <Button
                                                onClick={handleAddStagingItem}
                                                variant="ghost"
                                                className="w-full h-12 border-2 border-dashed border-muted-foreground/20 hover:border-primary/50 hover:bg-background text-muted-foreground cursor-pointer"
                                                disabled={isEditPageLoading}
                                            >
                                                <Plus className="w-4 h-4 mr-2" />
                                                Add Item
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                )}
                            </TableBody>
                        </Table>
                    </div>

                    {renderPagination()}
                </div>
            </div>

            {/* Import Modal */}
            <ImportModal
                runId={runId}
                isOpen={isImportModalOpen}
                onClose={() => setIsImportModalOpen(false)}
                onSuccess={handleImportSuccess}
            />

            <ExecuteWizardModal
                open={isExecutionModalOpen}
                onOpenChange={(open) => {
                    setIsExecutionModalOpen(open)
                    if (!open) setExecutionItems([])
                }}
                wizardMode={wizardMode}
                runId={runId}
                runStatus={run?.status as PayrollRunStatus}
                runWalletAddress={(run?.walletAddress as Address | null) ?? null}
                runTokenAddress={run?.tokenAddress as Address}
                items={executionItems.length > 0 ? executionItems : items}
                refreshRun={refreshRunData}
            />

            <Dialog open={isEditPageSwitchDialogOpen} onOpenChange={(open) => {
                if (!open) {
                    handleCancelPageSwitch()
                    return
                }
                setIsEditPageSwitchDialogOpen(true)
            }}>
                <DialogContent className="max-w-md p-0 overflow-hidden tempo-border" showCloseButton={false}>
                    <DialogHeader className="p-6 pb-4">
                        <DialogTitle className="text-[22px] font-semibold text-foreground">Unsaved changes</DialogTitle>
                        <DialogDescription className="text-[13px] tempo-muted">
                            Save or discard edits on this page before moving to another page.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="flex-row justify-end gap-2 p-6 border-t border-[var(--tempo-border)] rounded-t-xl bg-background">
                        <Button
                            variant="ghost"
                            onClick={handleCancelPageSwitch}
                            disabled={isSaving}
                            className="cursor-pointer"
                        >
                            Cancel
                        </Button>
                        <Button
                            variant="outline"
                            onClick={handleDiscardCurrentPageAndSwitch}
                            disabled={isSaving}
                            className="tempo-btn-secondary cursor-pointer"
                        >
                            Discard and continue
                        </Button>
                        <Button
                            onClick={handleSaveCurrentPageAndSwitch}
                            disabled={isSaving}
                            className="tempo-btn-primary cursor-pointer min-w-[144px]"
                        >
                            {isSaving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                            {isSaving ? "Saving..." : "Save and continue"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </Layout>
    )
}
