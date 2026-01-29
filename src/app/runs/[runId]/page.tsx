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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { ExecuteWizardModal } from "@/components/execute/execute-wizard-modal"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Input } from "@/components/ui/input"
import { getRun, getRunTimeline, listItems, createItems, cancelExecute, submitReinspect, clearDraftItems, Run, Item, CreateItemPayload, ItemPurpose, RunTimelineLog, PayrollRunStatus } from "@/lib/api/runs"
import { useAuth } from "@/components/auth/auth-provider"
import { useOrgStore } from "@/stores/use-org-store"
import { ImportModal } from "@/components/items/import-modal"
import { RefreshCw, Download, Plus, Trash2, FileUp, Eraser, Pencil, Save, X, Loader2, Copy } from "lucide-react"
import { Address, formatUnits } from "viem"
import { chainLabelById } from "@/constants/chains"


export default function RunDetailPage() {
    const params = useParams()
    const runId = params.runId as string
    const { currentOrgId, organizations } = useOrgStore()
    useAuth()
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
            <div className="space-y-8">
                {/* Header & Actions */}
                <div className="flex flex-col gap-6">
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                        <div className="space-y-1">
                            <h1 className="text-2xl font-bold tracking-tight">Run Detail</h1>
                            <div className="text-sm text-muted-foreground font-mono">{run.id}</div>
                        </div>

                        <div className="flex items-center gap-3">
                            {/* Secondary Actions */}
                            <div className="flex items-center gap-2 mr-2">
                                {shouldShowRefresh && (
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs text-muted-foreground hidden sm:inline-block tabular-nums w-24 text-right">
                                            Auto-refresh: {refreshCountdown}s
                                        </span>
                                        <Button
                                            variant="outline"
                                            size="icon"
                                            onClick={handleRefresh}
                                            disabled={isRefreshing}
                                            className="h-9 w-9"
                                            title="Refresh status"
                                        >
                                            <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                                        </Button>
                                    </div>
                                )}
                                <Button variant="outline" size="icon" disabled title="Export report">
                                    <Download className="h-4 w-4" />
                                </Button>
                            </div>

                            {/* Primary Actions */}
                            <div className="flex items-center gap-2">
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
                                        variant="default"
                                        onClick={() => {
                                            setWizardMode('fresh')
                                            setIsExecutionModalOpen(true)
                                        }}
                                        disabled={!canOpenWizard}
                                        title={!canOpenWizard ? "Resolve pending items or exit edit mode to proceed" : "Re-run this payroll"}
                                    >
                                        Re-execute
                                    </Button>
                                )}

                                {canExecute && (
                                    <Button
                                        variant="default"
                                        onClick={() => {
                                            setWizardMode('fresh')
                                            setIsExecutionModalOpen(true)
                                        }}
                                        disabled={!canOpenWizard}
                                        title={!canOpenWizard ? "Add items and save changes to execute" : "Start payroll execution"}
                                    >
                                        Execute Run
                                    </Button>
                                )}

                                {canContinue && (
                                    <>
                                        {canCancel && (
                                            <Button
                                                variant="destructive"
                                                onClick={handleCancelExecution}
                                                disabled={isPageLocked}
                                                title="Stop the current execution process"
                                            >
                                                {isCancelingExecution ? "Canceling..." : "Cancel Execution"}
                                            </Button>
                                        )}
                                        <Button
                                            variant="default"
                                            onClick={() => {
                                                setWizardMode('resume')
                                                setIsExecutionModalOpen(true)
                                            }}
                                            disabled={!canOpenWizard}
                                            title={!canOpenWizard ? "Resolve pending states to continue" : "Resume execution"}
                                        >
                                            Continue
                                        </Button>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>
                    <Separator />
                </div>

                {/* Run Info Cards */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
                    {/* Left 2/3: Context Card */}
                    <Card className="lg:col-span-2 shadow-sm border-muted/60">
                        <CardHeader className="border-muted/40 bg-muted/5">
                            <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Context Details</CardTitle>
                        </CardHeader>
                        <CardContent className="px-6 py-2">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-4">
                                {/* Overview Section */}
                                <div className="space-y-3">
                                    <h4 className="text-[10px] font-bold text-foreground/50 uppercase flex items-center gap-1.5 tracking-widest">
                                        <div className="w-1 h-2.5 bg-primary/60 rounded-full" />
                                        Overview
                                    </h4>
                                    <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
                                        <div className="col-span-1">
                                            <div className="text-[10px] font-medium text-muted-foreground mb-0.5">Period</div>
                                            <div className="text-sm font-semibold truncate" title={run.period}>{run.period}</div>
                                        </div>
                                        <div className="col-span-1">
                                            <div className="text-[10px] font-medium text-muted-foreground mb-0.5">Purpose</div>
                                            <div className="text-sm font-semibold truncate uppercase" title={run.purpose}>{run.purpose}</div>
                                        </div>
                                        <div className="col-span-2">
                                            <div className="text-[10px] font-medium text-muted-foreground mb-0.5">Org Name</div>
                                            <div className="text-sm font-semibold truncate" title={organizations?.find(org => org.id === run.orgId)?.name || ''}>
                                                {organizations?.find(org => org.id === run.orgId)?.name || '—'}
                                            </div>
                                        </div>
                                        <div className="col-span-2 flex gap-3 pt-1">
                                            <div className="bg-muted/30 px-3 py-2 rounded-lg border border-border/40 flex-1">
                                                <div className="text-[9px] font-bold text-muted-foreground uppercase leading-none mb-1.5">Items</div>
                                                <div className="text-xl font-bold text-primary leading-none">{run.itemCount}</div>
                                            </div>
                                            <div className="bg-muted/30 px-3 py-2 rounded-lg border border-border/40 flex-2">
                                                <div className="text-[9px] font-bold text-muted-foreground uppercase leading-none mb-1.5">Total Amount</div>
                                                <div className="text-xl font-bold text-primary leading-none truncate" title={`${formatUnits(BigInt(run.totalAmount ?? 0), run.tokenDecimals)} ${run.tokenSymbol}`}>
                                                    {run.totalAmount ? formatUnits(BigInt(run.totalAmount), run.tokenDecimals) : '0'}
                                                    <span className="text-[10px] ml-1 font-medium text-muted-foreground/70">{run.tokenSymbol}</span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Payment Details Section */}
                                <div className="space-y-3 border-l border-muted/20 pl-0 md:pl-12">
                                    <h4 className="text-[10px] font-bold text-foreground/50 uppercase flex items-center gap-1.5 tracking-widest">
                                        <div className="w-1 h-2.5 bg-primary/60 rounded-full" />
                                        Payment Details
                                    </h4>
                                    <div className="grid grid-cols-1 gap-2.5">
                                        <div className="grid grid-cols-2 gap-4">
                                            <div>
                                                <div className="text-[10px] font-medium text-muted-foreground mb-0.5">Chain</div>
                                                <div className="text-sm font-semibold truncate">
                                                    {chainLabelById[run.chainId] ?? `Chain ${run.chainId}`}
                                                </div>
                                            </div>
                                            <div>
                                                <div className="text-[10px] font-medium text-muted-foreground mb-0.5">Token</div>
                                                <div className="flex items-center gap-1">
                                                    <div className="text-sm font-semibold">{run.tokenSymbol}</div>
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-4 w-4 text-muted-foreground hover:text-primary transition-colors"
                                                        onClick={() => navigator.clipboard.writeText(run.tokenAddress)}
                                                        title="Copy token address"
                                                    >
                                                        <Copy className="h-2.5 w-2.5" />
                                                    </Button>
                                                </div>
                                            </div>
                                        </div>
                                        <div>
                                            <div className="text-[10px] font-medium text-muted-foreground mb-0.5">Funding Wallet</div>
                                            <div className="flex items-center gap-1.5 w-full">
                                                <div className="text-[10px] font-mono text-muted-foreground bg-muted/50 px-2 py-1.5 rounded border border-border/40 flex-1 truncate">
                                                    {run.walletAddress}
                                                </div>
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-6 w-6 text-muted-foreground"
                                                    onClick={() => navigator.clipboard.writeText(run.walletAddress)}
                                                >
                                                    <Copy className="h-3 w-3" />
                                                </Button>
                                            </div>
                                        </div>
                                        <div className="pt-1 flex items-center justify-between">
                                            <div>
                                                <div className="text-[9px] font-medium text-muted-foreground uppercase">Last Updated</div>
                                                <div className="text-[11px] text-foreground/60 font-mono">
                                                    {new Date(run.updatedAt).toLocaleString()}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    {/* Right 1/3: Status Card */}
                    <Card className="shadow-sm border-muted/60 flex flex-col">
                        <CardHeader className="border-muted/40 bg-muted/5">
                            <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Run Status</CardTitle>
                        </CardHeader>
                        <CardContent className="px-6 py-2 flex flex-col justify-between flex-1 gap-4">
                            <div className="space-y-4">
                                <div className="space-y-0.5">
                                    <div className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">Current State</div>
                                    <div className="text-2xl font-black tracking-tighter text-foreground uppercase italic leading-none">
                                        {run.status}
                                    </div>
                                </div>

                                {/* Lifecycle Alerts */}
                                {(run.status === PayrollRunStatus.SUBMITTED || canReexecute || canReinspect) && (
                                    <div className="rounded-lg bg-primary/5 p-3 text-[11px] text-muted-foreground border border-primary/10 animate-in fade-in duration-500">
                                        {run.status === PayrollRunStatus.SUBMITTED && (
                                            <p className="leading-snug">
                                                <span className="font-bold text-primary block mb-0.5">SUBMITTED</span>
                                                Pending network finality.
                                            </p>
                                        )}
                                        {canReexecute && (
                                            <p className="leading-snug">
                                                <span className="font-bold text-primary block mb-0.5">INCOMPLETE</span>
                                                Execution interrupted. You can retry.
                                            </p>
                                        )}
                                        {canReinspect && (
                                            <p className="leading-snug">
                                                <span className="font-bold text-primary block mb-0.5">REINSPECT</span>
                                                Settlement failed. Check status.
                                            </p>
                                        )}
                                    </div>
                                )}
                            </div>

                            <div className="pt-2 mt-auto border-t border-muted/20 flex items-center justify-between">
                                <div className="flex items-center gap-2 text-[9px] text-muted-foreground font-medium uppercase tracking-widest">
                                    <div className={`w-1.5 h-1.5 rounded-full ${run.status === 'draft' ? 'bg-yellow-400' : run.status === 'failed' ? 'bg-red-500' : 'bg-green-500 animate-pulse'}`} />
                                    Live Sync
                                </div>
                            </div>
                        </CardContent>
                    </Card>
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
                            <div className="relative mx-4 mb-12 mt-8">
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
                                                <div className={`mt-3 text-sm font-medium transition-colors duration-300 ${isReached ? (isFailedExecution ? 'text-destructive' : 'text-foreground') : 'text-muted-foreground'}`}>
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
                <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                        <div>
                            <h2 className="text-lg font-semibold tracking-tight">Items</h2>
                            <p className="text-sm text-muted-foreground">
                                Manage recipient addresses and amounts for this run.
                            </p>
                        </div>
                        <div className="flex items-center gap-2">
                            {!isEditMode && run?.status === 'draft' && items.length > 0 && (
                                <Dialog
                                    open={isClearItemsDialogOpen}
                                    onOpenChange={setIsClearItemsDialogOpen}
                                >
                                    <Button
                                        onClick={() => setIsClearItemsDialogOpen(true)}
                                        variant="ghost"
                                        size="sm"
                                        disabled={isClearingItems || isPageLocked}
                                        className="text-muted-foreground hover:text-destructive"
                                    >
                                        <Eraser className="w-4 h-4 mr-2" />
                                        Clear Items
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
                                            <Button
                                                onClick={handleClearItems}
                                                disabled={isClearingItems || isPageLocked}
                                                variant="destructive"
                                            >
                                                {isClearingItems ? "Clearing..." : "Clear All"}
                                            </Button>
                                        </DialogFooter>
                                    </DialogContent>
                                </Dialog>
                            )}

                            {!isEditMode && run?.status === 'draft' && (
                                <>
                                    <Button
                                        onClick={() => setIsImportModalOpen(true)}
                                        disabled={isEditMode || isPageLocked}
                                        variant="outline"
                                        size="sm"
                                    >
                                        <FileUp className="w-4 h-4 mr-2" />
                                        Import CSV
                                    </Button>
                                    <Button
                                        onClick={() => setIsEditMode(true)}
                                        variant="default"
                                        size="sm"
                                    >
                                        <Pencil className="w-4 h-4 mr-2" />
                                        Edit / Add
                                    </Button>
                                </>
                            )}

                            {isEditMode && (
                                <div className="flex items-center gap-2 bg-muted/30 p-1 rounded-lg border border-border/50">
                                    <Button
                                        onClick={handleCancelEdit}
                                        variant="ghost"
                                        size="sm"
                                        disabled={isSaving || isPageLocked}
                                    >
                                        <X className="w-4 h-4 mr-2" />
                                        Cancel
                                    </Button>
                                    <Button
                                        onClick={handleSaveItems}
                                        disabled={isSaving || isPageLocked}
                                        size="sm"
                                    >
                                        {isSaving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
                                        {isSaving ? "Saving..." : "Save Changes"}
                                    </Button>
                                </div>
                            )}
                        </div>
                    </div>

                    {!isEditMode && items.length === 0 && stagingItems.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-12 text-center border rounded-lg bg-muted/5 border-dashed">
                            <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mb-4">
                                <Plus className="w-6 h-6 text-muted-foreground" />
                            </div>
                            <h3 className="text-lg font-medium">No items yet</h3>
                            <p className="text-sm text-muted-foreground max-w-sm mt-2 mb-6">
                                Add recipients to this payroll run. You can import from a CSV file or add them manually.
                            </p>
                            <div className="flex gap-4">
                                <Button
                                    onClick={() => setIsImportModalOpen(true)}
                                    variant="outline"
                                >
                                    <FileUp className="w-4 h-4 mr-2" />
                                    Import CSV
                                </Button>
                                <Button
                                    onClick={() => setIsEditMode(true)}
                                >
                                    <Plus className="w-4 h-4 mr-2" />
                                    Add Manually
                                </Button>
                            </div>
                        </div>
                    ) : (
                        <div className="rounded-md border">
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-muted/50 hover:bg-muted/50">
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
                                            <TableCell className="w-[60px] font-mono text-muted-foreground">
                                                {item.itemIndex}
                                            </TableCell>
                                            <TableCell className="flex-1 min-w-[260px]">
                                                <div className="text-sm font-mono">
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
                                                <div className="text-sm text-muted-foreground">{item.note || "—"}</div>
                                            </TableCell>
                                            <TableCell className="flex-1 min-w-[200px]">
                                                <div className="flex items-center gap-2">
                                                    <div className="text-sm font-mono text-muted-foreground">
                                                        {item.memo ? formatMemo(item.memo) : "—"}
                                                    </div>
                                                    {item.memo && (
                                                        <Button
                                                            variant="ghost"
                                                            size="icon"
                                                            onClick={() => navigator.clipboard.writeText(item.memo!)}
                                                            className="h-6 w-6"
                                                            title="Copy Memo"
                                                        >
                                                            <span className="sr-only">Copy</span>
                                                            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-copy"><rect width="14" height="14" x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg>
                                                        </Button>
                                                    )}
                                                </div>
                                            </TableCell>
                                            <TableCell className="w-[120px]">
                                                <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium 
                                                    ${item.status === 'pending' ? 'bg-secondary text-secondary-foreground' : ''}
                                                    ${item.status === 'success' ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : ''}
                                                    ${item.status === 'failed' ? 'bg-destructive/10 text-destructive' : ''}
                                                `}>
                                                    {item.status}
                                                </span>
                                            </TableCell>
                                        </TableRow>
                                    ))}

                                    {/* Staging items Header */}
                                    {stagingItems.length > 0 && (
                                        <TableRow className="bg-muted/30 hover:bg-muted/30 border-t-2 border-dashed">
                                            <TableCell colSpan={7} className="py-2">
                                                <div className="flex items-center text-xs font-medium text-muted-foreground pl-2">
                                                    <Plus className="w-3 h-3 mr-1" />
                                                    New Items (Staging)
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    )}

                                    {/* Staging items */}
                                    {stagingItems.map((item, index) => (
                                        <TableRow key={`staging-${index}`} className="bg-muted/30">
                                            <TableCell className="w-[60px] font-mono text-muted-foreground">
                                                <Plus className="w-3 h-3" />
                                            </TableCell>
                                            <TableCell className="flex-1 min-w-[260px]">
                                                <div className="space-y-1">
                                                    <Input
                                                        value={item.payeeAddress}
                                                        onChange={(e) => handleStagingItemChange(index, "payeeAddress", e.target.value)}
                                                        placeholder="0x..."
                                                        className={`h-8 font-mono text-xs ${validationErrors[`staging_${index}_payeeAddress`] ? "border-destructive focus-visible:ring-destructive" : ""}`}
                                                    />
                                                    {validationErrors[`staging_${index}_payeeAddress`] && (
                                                        <p className="text-[10px] text-destructive">{validationErrors[`staging_${index}_payeeAddress`]}</p>
                                                    )}
                                                </div>
                                            </TableCell>
                                            <TableCell className="w-[160px]">
                                                <div className="space-y-1">
                                                    <select
                                                        value={item.purpose}
                                                        onChange={(e) => handleStagingItemChange(index, "purpose", e.target.value as ItemPurpose)}
                                                        className={`flex h-8 w-full rounded-md border border-input bg-background px-2 py-1 text-xs shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 ${validationErrors[`staging_${index}_purpose`] ? "border-destructive" : ""}`}
                                                    >
                                                        {Object.values(ItemPurpose).map((purpose) => (
                                                            <option key={purpose} value={purpose}>
                                                                {purpose}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                            </TableCell>
                                            <TableCell className="w-[140px]">
                                                <div className="space-y-1">
                                                    <Input
                                                        value={item.amount}
                                                        onChange={(e) => handleStagingItemChange(index, "amount", e.target.value)}
                                                        placeholder="Amount"
                                                        className={`h-8 text-xs font-mono ${validationErrors[`staging_${index}_amount`] ? "border-destructive focus-visible:ring-destructive" : ""}`}
                                                    />
                                                </div>
                                            </TableCell>
                                            <TableCell className="flex-1 min-w-[200px]">
                                                <Input
                                                    value={item.note || ""}
                                                    onChange={(e) => handleStagingItemChange(index, "note", e.target.value)}
                                                    placeholder="Note"
                                                    className="h-8 text-xs"
                                                />
                                            </TableCell>
                                            <TableCell className="flex-1 min-w-[200px]">
                                                <div className="text-xs text-muted-foreground">—</div>
                                            </TableCell>
                                            <TableCell className="w-[120px]">
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    onClick={() => handleRemoveStagingItem(index)}
                                                    className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    ))}

                                    {isEditMode && (
                                        <TableRow className="bg-muted/50 hover:bg-muted/50 border-t border-dashed">
                                            <TableCell colSpan={7} className="p-2">
                                                <Button
                                                    onClick={handleAddStagingItem}
                                                    variant="ghost"
                                                    className="w-full h-12 border-2 border-dashed border-muted-foreground/20 hover:border-primary/50 hover:bg-background text-muted-foreground"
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
