"use client"

import { useEffect, useState } from "react"
import { useParams } from "next/navigation"
import { Layout } from "@/components/layout/layout"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Input } from "@/components/ui/input"
import { getRun, listItems, createItems, Run, Item, CreateItemPayload } from "@/lib/api/runs"
import { useOrgStore } from "@/stores/use-org-store"
import { ImportModal } from "@/components/items/import-modal"

export default function RunDetailPage() {
    const params = useParams()
    const runId = params.runId as string
    const { currentOrgId } = useOrgStore()

    const [run, setRun] = useState<Run | null>(null)
    const [items, setItems] = useState<Item[]>([])
    const [loading, setLoading] = useState(true)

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
        setIsEditMode(false) // Exit edit mode if active
    }

    // Handle adding a new staging item
    const handleAddStagingItem = () => {
        setStagingItems(prev => [...prev, {
            payeeAddress: "",
            amount: "",
            memo: ""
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

        stagingItems.forEach((item, index) => {
            if (!item.payeeAddress) {
                errors[`staging_${index}_payeeAddress`] = "Payee address is required"
            } else if (!/^0x[a-fA-F0-9]{40}$/.test(item.payeeAddress)) {
                errors[`staging_${index}_payeeAddress`] = "Invalid EVM address format"
            }

            if (!item.amount) {
                errors[`staging_${index}_amount`] = "Amount is required"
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
                    <Button variant="outline" disabled>
                        Execute Run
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

                    {run.memo && (
                        <div>
                            <div className="text-sm font-medium text-muted-foreground">Memo</div>
                            <div className="text-sm">{run.memo}</div>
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

                    {items.length === 0 && stagingItems.length === 0 ? (
                        <div className="text-center py-8 text-muted-foreground">
                            No items found
                        </div>
                    ) : (
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="flex-1 min-w-[260px]">Payee</TableHead>
                                    <TableHead className="w-[140px]">Amount</TableHead>
                                    <TableHead className="flex-1 min-w-[200px]">Memo</TableHead>
                                    <TableHead className="w-[120px]">Status</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {/* Existing items */}
                                {items.map((item) => (
                                    <TableRow key={item.id}>
                                        <TableCell className="flex-1 min-w-[260px]">
                                            <div>
                                                {item.payeeLabel && (
                                                    <div className="font-medium">{item.payeeLabel}</div>
                                                )}
                                                <div className="text-sm text-muted-foreground font-mono">
                                                    {item.payeeAddress}
                                                </div>
                                            </div>
                                        </TableCell>
                                        <TableCell className="font-mono w-[140px]">
                                            {item.amount}
                                        </TableCell>
                                        <TableCell className="flex-1 min-w-[200px]">
                                            <div className="text-sm">
                                                {item.memo || "—"}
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
                                                value={item.memo || ""}
                                                onChange={(e) => handleStagingItemChange(index, "memo", e.target.value)}
                                                placeholder="Memo (optional)"
                                                className="w-full min-w-0"
                                            />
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
                                        <TableCell colSpan={4}>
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
                orgId={currentOrgId || ''}
                isOpen={isImportModalOpen}
                onClose={() => setIsImportModalOpen(false)}
                onSuccess={handleImportSuccess}
            />
        </Layout>
    )
}
