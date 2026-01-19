"use client"

import { useEffect, useState } from "react"
import { useParams } from "next/navigation"
import { Layout } from "@/components/layout/layout"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Input } from "@/components/ui/input"
import { getRun, listItems, createItems, executeRun, submitTx, Run, Item, CreateItemPayload, ItemPurpose } from "@/lib/api/runs"
import { useOrgStore } from "@/stores/use-org-store"
import { ImportModal } from "@/components/items/import-modal"

export default function RunDetailPage() {
    const params = useParams()
    const runId = params.runId as string
    const { currentOrgId } = useOrgStore()

    const formatMemo = (memo?: string | null) => {
        if (!memo) return null
        return `${memo.slice(0, 8)}…`
    }

    const [run, setRun] = useState<Run | null>(null)
    const [items, setItems] = useState<Item[]>([])
    const [loading, setLoading] = useState(true)
    const [isExecuting, setIsExecuting] = useState(false)

    // Import modal state
    const [isImportModalOpen, setIsImportModalOpen] = useState(false)

    // Edit mode state
    const [isEditMode, setIsEditMode] = useState(false)
    const [stagingItems, setStagingItems] = useState<CreateItemPayload[]>([])
    const [isSaving, setIsSaving] = useState(false)
    const [validationErrors, setValidationErrors] = useState<Record<string, string>>({})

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
                const [runData, itemsData] = await Promise.all([
                    getRun(runId),
                    listItems(runId)
                ])
                setRun(runData)
                setItems(itemsData.items)
            } catch (error) {
                console.error('Failed to load run detail:', error)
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

    // Handle import success
    const handleImportSuccess = async () => {
        await refreshItems()
        setStagingItems([])
        setValidationErrors({})
        setIsEditMode(false) // Exit edit mode if active
    }

    const handleExecuteRun = async () => {
        if (!runId) return

        setIsExecuting(true)
        try {
            await executeRun(runId)
            const txHash =
                '0x' +
                Array.from(crypto.getRandomValues(new Uint8Array(32)))
                    .map(b => b.toString(16).padStart(2, '0'))
                    .join('')
            await submitTx(runId, txHash)
            const [runData, itemsData] = await Promise.all([
                getRun(runId),
                listItems(runId)
            ])
            setRun(runData)
            setItems(itemsData.items)
        } catch (error) {
            console.error('Failed to execute run:', error)
        } finally {
            setIsExecuting(false)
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
                    <Button
                        variant="outline"
                        onClick={handleExecuteRun}
                        disabled={isExecuting || run.status !== 'draft' || isEditMode || stagingItems.length > 0}
                    >
                        {isExecuting ? "Executing..." : "Execute Run"}
                    </Button>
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
                            <div className="text-sm font-medium text-muted-foreground">Status</div>
                            <div className="text-sm font-medium">{run.status}</div>
                        </div>
                        <div>
                            <div className="text-sm font-medium text-muted-foreground">Updated At</div>
                            <div className="text-sm">{new Date(run.updatedAt).toLocaleString()}</div>
                        </div>
                    </div>

                    {run.purpose && (
                        <div>
                            <div className="text-sm font-medium text-muted-foreground">Purpose</div>
                            <div className="text-sm">{run.purpose}</div>
                        </div>
                    )}

                    <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                        <div>
                            <div className="text-sm font-medium text-muted-foreground">Token</div>
                            <div className="text-sm">{run.token}</div>
                        </div>
                        <div>
                            <div className="text-sm font-medium text-muted-foreground">Token Address</div>
                            <div className="text-sm font-mono">{run.tokenAddress}</div>
                        </div>
                        <div>
                            <div className="text-sm font-medium text-muted-foreground">Organization ID</div>
                            <div className="text-sm font-mono">{run.orgId}</div>
                        </div>
                    </div>
                </div>

                {/* Items 列表 */}
                <div>
                    <div className="flex justify-between items-center mb-4">
                        <h2 className="text-lg font-semibold">Items</h2>
                        <div className="flex space-x-2">
                            {!isEditMode && run?.status === 'draft' && (
                                <Button
                                    onClick={() => setIsImportModalOpen(true)}
                                    disabled={isEditMode}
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
                                        disabled={stagingItems.length === 0 || isSaving}
                                    >
                                        {isSaving ? "Saving..." : "Save"}
                                    </Button>
                                    <Button
                                        onClick={handleCancelEdit}
                                        variant="outline"
                                        disabled={isSaving}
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
                                            {item.amount}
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
        </Layout>
    )
}
