"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useParams } from "next/navigation"
import { Layout } from "@/components/layout/layout"
import { Button } from "@/components/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle
} from "@/components/ui/dialog"
import { ExecuteWizardModal } from "@/components/execute/execute-wizard-modal"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Input } from "@/components/ui/input"
import { getRun, getRunTimeline, listItems, createItems, cancelExecute, submitReinspect, clearDraftItems, Run, Item, CreateItemPayload, ItemPurpose, RunTimelineLog, PayrollRunStatus } from "@/lib/api/runs"
import { useAuth } from "@/components/auth/auth-provider"
import { useOrgStore } from "@/stores/use-org-store"
import { ImportModal } from "@/components/items/import-modal"
import { Loader2 } from "lucide-react"
import { Address, formatUnits } from "viem"


export default function RunDetailPage() {
    const params = useParams()
    const runId = params.runId as string
    const { currentOrgId } = useOrgStore()
    const { user } = useAuth()
    const formatMemo = (memo?: string | null) => {
        if (!memo) return null
        return `${memo.slice(0, 8)}…`
    }

    const [run, setRun] = useState<Run | null>(null)
    const [items, setItems] = useState<Item[]>([])
    const [timelineLogs, setTimelineLogs] = useState<RunTimelineLog[]>([])
    const [loading, setLoading] = useState(true)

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
    const refreshCooldownRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    // Edit mode state
    const [isEditMode, setIsEditMode] = useState(false)
    const [stagingItems, setStagingItems] = useState<CreateItemPayload[]>([])
    const [isSaving, setIsSaving] = useState(false)
    const [validationErrors, setValidationErrors] = useState<Record<string, string>>({})

    // const isPageLocked = isExecuting || isCancelingExecution || executionActionPending
    const isPageLocked = false
    const shouldShowRefresh = run?.status === PayrollRunStatus.SUBMITTED
    const hasEverSubmitted = timelineLogs.some((log) => log.toStatus === PayrollRunStatus.SUBMITTED)
    const hasDraftToExecuting = timelineLogs.some((log) => (
        log.fromStatus === PayrollRunStatus.DRAFT
        && log.toStatus === PayrollRunStatus.EXECUTING
    ))
    const canOpenWizard = !isPageLocked
        && items.length > 0
        && !isEditMode
        && stagingItems.length === 0
        && !isImportModalOpen
        && !isClearItemsDialogOpen
        && !isClearingItems
    const canExecute = run?.status === PayrollRunStatus.DRAFT
    const canContinue = run?.status === PayrollRunStatus.EXECUTING && !hasEverSubmitted
    const canCancel = run?.status === PayrollRunStatus.EXECUTING && !hasEverSubmitted
    const canReinspect = run?.status === PayrollRunStatus.FAILED && hasEverSubmitted
    const canReexecute = run?.status === PayrollRunStatus.FAILED && !hasEverSubmitted && !hasDraftToExecuting
    // 数据加载
    // Reset edit mode when runId or orgId changes
    useEffect(() => {
        setIsEditMode(false)
        setStagingItems([])
        setValidationErrors({})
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
                    listItems(runId),
                    getRunTimeline(runId)
                ])
                setRun(runData)
                setItems(itemsData.items)
                setTimelineLogs(timelineData.logs)
            } catch (error) {
                console.error('Failed to load run detail:', error)
                setTimelineLogs([])
            } finally {
                setLoading(false)
            }
        }

        loadData()
    }, [runId, currentOrgId])

    // Function to refresh items
    const refreshItems = async () => {
        if (!runId) return

        try {
            const itemsData = await listItems(runId)
            setItems(itemsData.items)
        } catch (error) {
            console.error('Failed to refresh items:', error)
        }
    }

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

    const refreshRunData = useCallback(async () => {
        if (!runId) return

        try {
            const [runData, itemsData, timelineData] = await Promise.all([
                getRun(runId),
                listItems(runId),
                getRunTimeline(runId)
            ])
            setRun(runData)
            setItems(itemsData.items)
            setTimelineLogs(timelineData.logs)
        } catch (error) {
            console.error('Failed to refresh run data:', error)
        }
    }, [runId])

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

    // Handle import success
    const handleImportSuccess = async () => {
        await refreshItems()
        setStagingItems([])
        setValidationErrors({})
        setIsEditMode(false) // Exit edit mode if active
    }

    const handleClearItems = async () => {
        setIsClearingItems(true)
        try {
            await clearDraftItems(runId)
            await refreshItems()
            setIsClearItemsDialogOpen(false)
        } catch (error) {
            console.error("Failed to clear items:", error)
        } finally {
            setIsClearingItems(false)
        }
    }

    const handleCancelExecution = async () => {
        if (!runId) return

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
        setStagingItems(prev => [...prev, {
            payeeAddress: "",
            amount: "",
            purpose: ItemPurpose.SALARY,
            note: "",
        }])
    }

    // Handle input change for staging item
    const handleStagingItemChange = (index: number, field: keyof CreateItemPayload, value: string) => {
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

    // Validate staging items
    const validateStagingItems = (): boolean => {
        const errors: Record<string, string> = {}
        const validPurposes = Object.values(ItemPurpose)

        stagingItems.forEach((item, index) => {
            if (!item.payeeAddress) {
                errors[`staging_${index}_payeeAddress`] = "Payee address is required"
            } else if (!/^0x[a-fA-F0-9]{40}$/.test(item.payeeAddress)) {
                errors[`staging_${index}_payeeAddress`] = "Invalid EVM address format"
            }

            if (!item.amount) {
                errors[`staging_${index}_amount`] = "Amount is required"
            }

            if (!item.purpose || !validPurposes.includes(item.purpose)) {
                errors[`staging_${index}_purpose`] = "Purpose is required"
            }
        })

        setValidationErrors(errors)
        return Object.keys(errors).length === 0
    }

    // Handle removing a staging item
    const handleRemoveStagingItem = (index: number) => {
        setStagingItems(prev => prev.filter((_, i) => i !== index))
    }

    // Handle saving all staging items
    const handleSaveItems = async () => {
        if (stagingItems.length === 0) return

        if (!validateStagingItems()) return

        setIsSaving(true)
        try {
            await createItems(runId, stagingItems)
            await refreshItems()
            setStagingItems([])
            setValidationErrors({})
            setIsEditMode(false)
        } catch (error) {
            console.error('Failed to save items:', error)
        } finally {
            setIsSaving(false)
        }
    }

    // Handle canceling edit mode
    const handleCancelEdit = () => {
        setStagingItems([])
        setValidationErrors({})
        setIsEditMode(false)
    }

    // 边界条件：未准备好
    if (!runId || !currentOrgId) {
        return (
            <Layout>
                <div className="p-8 text-sm text-muted-foreground">
                    Loading...
                </div>
            </Layout>
        )
    }

    if (loading) {
        return (
            <Layout>
                <div className="p-8 text-sm text-muted-foreground">
                    Loading...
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
            <div className="space-y-6">
                {/* 操作按钮 */}
                <div className="flex justify-end space-x-2">
                    {canReinspect && (
                        <Button
                            variant="outline"
                            onClick={handleReinspectRun}
                            disabled={isPageLocked || isReinspecting}
                        >
                            {isReinspecting ? "Reinspecting..." : "Reinspect"}
                        </Button>
                    )}
                    {canReexecute && (
                        <Button
                            variant="outline"
                            onClick={() => {
                                setWizardMode('fresh')
                                setIsExecutionModalOpen(true)
                            }}
                            disabled={!canOpenWizard}
                        >
                            Re-execute
                        </Button>
                    )}
                    {canExecute && (
                        <Button
                            variant="outline"
                            onClick={() => {
                                setWizardMode('fresh')
                                setIsExecutionModalOpen(true)
                            }}
                            disabled={!canOpenWizard}
                        >
                            Execute
                        </Button>
                    )}
                    {canContinue && (
                        <>
                            <Button
                                variant="outline"
                                onClick={() => {
                                    setWizardMode('resume')
                                    setIsExecutionModalOpen(true)
                                }}
                                disabled={!canOpenWizard}
                            >
                                Continue
                            </Button>
                            {canCancel && (
                                <Button
                                    variant="outline"
                                    onClick={handleCancelExecution}
                                    disabled={isPageLocked}
                                >
                                    {isCancelingExecution ? "Canceling..." : "Cancel Execution"}
                                </Button>
                            )}
                        </>
                    )}
                    {/* TODO: Implement export logic (CSV / report). This is a placeholder button. */}
                    <Button variant="outline" disabled>
                        Export
                    </Button>
                    <Button variant="outline" disabled>
                        Cancel
                    </Button>
                </div>

                {/* Run 基本信息 */}
                <div className="space-y-4">
                    <h1 className="text-2xl font-semibold">Run Detail</h1>

                    <div className="space-y-2">
                        <div className="text-sm font-semibold text-foreground">Run Identity</div>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                            <div>
                                <div className="text-sm font-medium text-muted-foreground">Run ID</div>
                                <div className="text-sm font-mono">{run.id}</div>
                            </div>
                            <div>
                                <div className="text-sm font-medium text-muted-foreground">Period</div>
                                <div className="text-sm">{run.period}</div>
                            </div>
                            <div>
                                <div className="text-sm font-medium text-muted-foreground">Purpose</div>
                                <div className="text-sm">{run.purpose}</div>
                            </div>
                            <div>
                                <div className="text-sm font-medium text-muted-foreground">Organization ID</div>
                                <div className="text-sm font-mono">{run.orgId}</div>
                            </div>
                            <div>
                                <div className="text-sm font-medium text-muted-foreground">Created By</div>
                                <div className="text-sm">
                                    {((): string => {
                                        const metadata = run.metadata as Record<string, unknown> | undefined
                                        const createdBy = metadata?.createdBy ?? metadata?.created_by
                                        if (typeof createdBy === 'string' && createdBy.length > 0) {
                                            return createdBy === user?.id ? 'You' : `${createdBy.slice(0, 8)}…`
                                        }
                                        return '—'
                                    })()}
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="space-y-2">
                        <div className="text-sm font-semibold text-foreground">Asset / Chain</div>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                            <div>
                                <div className="text-sm font-medium text-muted-foreground">Chain</div>
                                <div className="text-sm">
                                    {((): string => {
                                        const chainLabelById: Record<number, string> = {
                                            1: 'Ethereum',
                                            8453: 'Base',
                                            43114: 'Avalanche'
                                        }
                                        return chainLabelById[run.chainId] ?? `Chain ${run.chainId}`
                                    })()}
                                </div>
                            </div>
                            <div>
                                <div className="text-sm font-medium text-muted-foreground">Token</div>
                                <div className="text-sm">{run.tokenSymbol}</div>
                            </div>
                            <div>
                                <div className="text-sm font-medium text-muted-foreground">Token Address</div>
                                <div className="text-sm font-mono">{run.tokenAddress}</div>
                            </div>
                        </div>
                    </div>

                    <div className="space-y-2">
                        <div className="text-sm font-semibold text-foreground">Lifecycle</div>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                            <div>
                                <div className="text-sm font-medium text-muted-foreground">Status</div>
                                <div className="text-sm font-medium">{run.status}</div>
                            </div>
                            <div>
                                <div className="text-sm font-medium text-muted-foreground">Updated At</div>
                                <div className="text-sm">{new Date(run.updatedAt).toLocaleString()}</div>
                            </div>
                        </div>
                        {shouldShowRefresh && (
                            <div className="flex flex-wrap items-center gap-3">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={handleRefresh}
                                    disabled={isRefreshing}
                                >
                                    {isRefreshing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                    Refresh
                                </Button>
                                <span className="text-xs text-muted-foreground">
                                    Auto refresh in {refreshCountdown}s
                                </span>
                            </div>
                        )}
                        {run.status === PayrollRunStatus.SUBMITTED && (
                            <p className="text-sm text-muted-foreground">
                                Submitted means the transaction has been sent on-chain.
                                Settlement will complete after the network finalizes the block, which may take a few minutes.
                            </p>
                        )}
                        {canReexecute && (
                            <p className="text-sm text-muted-foreground">
                                Execution was not completed. You can retry execution.
                            </p>
                        )}
                        {canReinspect && (
                            <p className="text-sm text-muted-foreground">
                                Transaction was submitted but settlement failed. You can reinspect the final status.
                            </p>
                        )}
                    </div>
                </div>

                {/* Timeline */}
                <div>
                    <h2 className="text-lg font-semibold mb-6">Timeline</h2>

                    {(() => {
                        const steps = [
                            PayrollRunStatus.DRAFT,
                            PayrollRunStatus.EXECUTING,
                            PayrollRunStatus.SUBMITTED,
                            PayrollRunStatus.SETTLED
                        ]
                        const labels: Partial<Record<PayrollRunStatus, string>> = {
                            [PayrollRunStatus.DRAFT]: 'Draft',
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
                            <div className="relative mx-4 mb-12 mt-4">
                                {/* Lines */}
                                <div className="absolute top-[5px] left-[60px] right-[60px] h-0.5 z-0" aria-hidden="true">
                                    <div className="absolute top-0 bottom-0 bg-muted w-full" />
                                    <div
                                        className="absolute top-0 bottom-0 bg-primary transition-all duration-500"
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
                                        const time = getTime(step)

                                        return (
                                            <div key={step} className="flex flex-col items-center w-[120px] relative group">
                                                {/* Node */}
                                                <div
                                                    className={`w-3 h-3 rounded-full border-2 z-20 transition-colors duration-300
                                                        ${isReached
                                                            ? 'border-primary bg-primary'
                                                            : 'border-muted-foreground/30 bg-background'
                                                        }
                                                        ${isCurrent ? 'ring-4 ring-primary/20' : ''}
                                                    `}
                                                />

                                                {/* Label */}
                                                <div className={`mt-3 text-sm font-medium transition-colors duration-300 ${isReached ? 'text-foreground' : 'text-muted-foreground'}`}>
                                                    {labels[step]}
                                                    {isFailedExecution && <span className="text-destructive ml-1">(Failed)</span>}
                                                </div>

                                                {/* Time */}
                                                <div className="text-xs text-muted-foreground mt-1 h-4">
                                                    {time ? new Date(time).toLocaleString() : '—'}
                                                </div>
                                                {isFailedExecution && (
                                                    <div className="text-xs text-destructive mt-1">
                                                        Failed
                                                    </div>
                                                )}
                                            </div>
                                        )
                                    })}
                                </div>
                            </div>
                        )
                    })()}
                </div>

                {/* Items 列表 */}
                <div>
                    <div className="flex justify-between items-center mb-4">
                        <h2 className="text-lg font-semibold">Items</h2>
                        <div className="flex space-x-2">
                            {!isEditMode && run?.status === 'draft' && items.length > 0 && (
                                <Dialog
                                    open={isClearItemsDialogOpen}
                                    onOpenChange={setIsClearItemsDialogOpen}
                                >
                                    <Button
                                        onClick={() => setIsClearItemsDialogOpen(true)}
                                        variant="outline"
                                        disabled={isClearingItems || isPageLocked}
                                    >
                                        Clear all items
                                    </Button>
                                    <DialogContent>
                                        <DialogHeader>
                                            <DialogTitle>Clear all items</DialogTitle>
                                            <DialogDescription>
                                                This will permanently remove all draft items in this run. Executed items will not be affected.
                                            </DialogDescription>
                                        </DialogHeader>
                                        <DialogFooter>
                                            <Button
                                                variant="outline"
                                                onClick={() => setIsClearItemsDialogOpen(false)}
                                                disabled={isClearingItems || isPageLocked}
                                            >
                                                Cancel
                                            </Button>
                                            <Button onClick={handleClearItems} disabled={isClearingItems || isPageLocked}>
                                                {isClearingItems ? "Clearing..." : "Clear"}
                                            </Button>
                                        </DialogFooter>
                                    </DialogContent>
                                </Dialog>
                            )}
                            {!isEditMode && run?.status === 'draft' && (
                                <Button
                                    onClick={() => setIsImportModalOpen(true)}
                                    disabled={isEditMode || isPageLocked}
                                    variant="outline"
                                >
                                    Import from file
                                </Button>
                            )}
                            {!isEditMode && run?.status === 'draft' && (
                                <Button
                                    onClick={() => setIsEditMode(true)}
                                    variant="outline"
                                >
                                    Edit
                                </Button>
                            )}
                            {isEditMode && (
                                <div>
                                    <Button
                                        onClick={handleSaveItems}
                                        disabled={isSaving || isPageLocked}
                                    >
                                        {isSaving ? "Saving..." : "Save"}
                                    </Button>
                                    <Button
                                        onClick={handleCancelEdit}
                                        variant="outline"
                                        disabled={isSaving || isPageLocked}
                                    >
                                        Cancel
                                    </Button>
                                </div>
                            )}
                        </div>
                    </div>

                    {!isEditMode && items.length === 0 && stagingItems.length === 0 ? (
                        <div className="text-center py-8 text-muted-foreground">
                            No items found
                        </div>
                    ) : (
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="w-[60px]">#</TableHead>
                                    <TableHead className="flex-1 min-w-[260px]">Payee Address</TableHead>
                                    <TableHead className="w-[160px]">Purpose</TableHead>
                                    <TableHead className="w-[140px]">Amount</TableHead>
                                    <TableHead className="flex-1 min-w-[200px]">Note</TableHead>
                                    <TableHead className="flex-1 min-w-[180px]">Memo</TableHead>
                                    <TableHead className="w-[140px]">Status</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {/* Existing items */}
                                {items.map((item) => (
                                    <TableRow key={item.id}>
                                        <TableCell className="w-[60px] font-mono">
                                            {item.itemIndex}
                                        </TableCell>
                                        <TableCell className="flex-1 min-w-[260px]">
                                            <div className="text-sm text-muted-foreground font-mono">
                                                {item.payeeAddress}
                                            </div>
                                        </TableCell>
                                        <TableCell className="w-[160px]">
                                            <div className="text-sm">{item.purpose || "—"}</div>
                                        </TableCell>
                                        <TableCell className="font-mono w-[140px]">
                                            {`${formatUnits(BigInt(item.amount ?? 0), run.tokenDecimals)} ${run.tokenSymbol}`}
                                        </TableCell>
                                        <TableCell className="flex-1 min-w-[200px]">
                                            <div className="text-sm">{item.note || "—"}</div>
                                        </TableCell>
                                        <TableCell className="flex-1 min-w-[200px]">
                                            <div className="flex items-center gap-2">
                                                <div className="text-sm font-mono">
                                                    {item.memo ? formatMemo(item.memo) : "—"}
                                                </div>
                                                {item.memo ? (() => {
                                                    const memo = item.memo
                                                    return (
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            onClick={() => navigator.clipboard.writeText(memo)}
                                                            className="h-6 px-2"
                                                        >
                                                            Copy
                                                        </Button>
                                                    )
                                                })() : null}
                                            </div>
                                        </TableCell>
                                        <TableCell className="w-[120px]">
                                            <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-secondary text-secondary-foreground">
                                                {item.status}
                                            </span>
                                        </TableCell>
                                    </TableRow>
                                ))}

                                {/* Staging items */}
                                {stagingItems.map((item, index) => (
                                    <TableRow key={`staging-${index}`} className="bg-muted/30">
                                        <TableCell className="w-[60px] font-mono">
                                            —
                                        </TableCell>
                                        <TableCell className="flex-1 min-w-[260px]">
                                            <div className="space-y-2">
                                                <Input
                                                    value={item.payeeAddress}
                                                    onChange={(e) => handleStagingItemChange(index, "payeeAddress", e.target.value)}
                                                    placeholder="0x..."
                                                    className={`w-full min-w-0 ${validationErrors[`staging_${index}_payeeAddress`] ? "border-destructive" : ""}`}
                                                />
                                                {validationErrors[`staging_${index}_payeeAddress`] && (
                                                    <p className="text-xs text-destructive">{validationErrors[`staging_${index}_payeeAddress`]}</p>
                                                )}
                                            </div>
                                        </TableCell>
                                        <TableCell className="w-[160px]">
                                            <div className="space-y-2">
                                                <select
                                                    value={item.purpose}
                                                    onChange={(e) => handleStagingItemChange(index, "purpose", e.target.value as ItemPurpose)}
                                                    className={`flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 ${validationErrors[`staging_${index}_purpose`] ? "border-destructive" : ""}`}
                                                >
                                                    {Object.values(ItemPurpose).map((purpose) => (
                                                        <option key={purpose} value={purpose}>
                                                            {purpose}
                                                        </option>
                                                    ))}
                                                </select>
                                                {validationErrors[`staging_${index}_purpose`] && (
                                                    <p className="text-xs text-destructive">{validationErrors[`staging_${index}_purpose`]}</p>
                                                )}
                                            </div>
                                        </TableCell>
                                        <TableCell className="w-[140px]">
                                            <div className="space-y-2">
                                                <Input
                                                    value={item.amount}
                                                    onChange={(e) => handleStagingItemChange(index, "amount", e.target.value)}
                                                    placeholder="100"
                                                    className={`w-full min-w-0 ${validationErrors[`staging_${index}_amount`] ? "border-destructive" : ""}`}
                                                />
                                                {validationErrors[`staging_${index}_amount`] && (
                                                    <p className="text-xs text-destructive">{validationErrors[`staging_${index}_amount`]}</p>
                                                )}
                                            </div>
                                        </TableCell>
                                        <TableCell className="flex-1 min-w-[200px]">
                                            <Input
                                                value={item.note || ""}
                                                onChange={(e) => handleStagingItemChange(index, "note", e.target.value)}
                                                placeholder="Note (optional)"
                                                className="w-full min-w-0"
                                            />
                                        </TableCell>
                                        <TableCell className="flex-1 min-w-[200px]">
                                            <div className="text-sm text-muted-foreground">—</div>
                                        </TableCell>
                                        <TableCell className="w-[120px]">
                                            <div className="flex items-center justify-between">
                                                <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-secondary text-secondary-foreground">
                                                    staging
                                                </span>
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => handleRemoveStagingItem(index)}
                                                    className="h-6 w-6 p-0 rounded-full"
                                                >
                                                    ×
                                                </Button>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ))}
                                {isEditMode && (
                                    <TableRow className="bg-muted/50">
                                        <TableCell colSpan={7}>
                                            <Button
                                                onClick={handleAddStagingItem}
                                                variant="outline"
                                                className="w-full py-6 border-dashed"
                                            >
                                                + Add Item
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                )}
                            </TableBody>
                        </Table>
                    )}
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
                onOpenChange={setIsExecutionModalOpen}
                wizardMode={wizardMode}
                runId={runId}
                runStatus={run?.status as PayrollRunStatus}
                runWalletAddress={run?.walletAddress as Address}
                runTokenAddress={run?.tokenAddress as Address}
                items={items}
                refreshRun={refreshRunData}
            />
        </Layout>
    )
}
