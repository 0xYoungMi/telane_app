"use client"

import { useEffect, useState } from "react"
import { useParams } from "next/navigation"
import { Layout } from "@/components/layout/layout"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { getRun, listItems, Run, Item } from "@/lib/api/runs"
import { useOrgStore } from "@/stores/use-org-store"

export default function RunDetailPage() {
    const params = useParams()
    const runId = params.runId as string
    const { currentOrgId } = useOrgStore()

    const [run, setRun] = useState<Run | null>(null)
    const [items, setItems] = useState<Item[]>([])
    const [loading, setLoading] = useState(true)

    // 数据加载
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
                    <h2 className="text-lg font-semibold mb-4">Items</h2>

                    {items.length === 0 ? (
                        <div className="text-center py-8 text-muted-foreground">
                            No items found
                        </div>
                    ) : (
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Payee</TableHead>
                                    <TableHead>Amount</TableHead>
                                    <TableHead>Status</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {items.map((item) => (
                                    <TableRow key={item.id}>
                                        <TableCell>
                                            <div>
                                                {item.payeeLabel && (
                                                    <div className="font-medium">{item.payeeLabel}</div>
                                                )}
                                                <div className="text-sm text-muted-foreground font-mono">
                                                    {item.payeeAddress}
                                                </div>
                                            </div>
                                        </TableCell>
                                        <TableCell className="font-mono">
                                            {item.amount}
                                        </TableCell>
                                        <TableCell>
                                            <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-secondary text-secondary-foreground">
                                                {item.status}
                                            </span>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </div>
            </div>
        </Layout>
    )
}
