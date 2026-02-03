"use client"

import React, { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Layout } from "@/components/layout/layout"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Skeleton } from "@/components/ui/skeleton"
import { listRuns, Run, ListRunsResponse } from "@/lib/api/runs"
import { useAuth } from "@/components/auth/auth-provider"
import { useOrgStore } from "@/stores/use-org-store"
import dayjs from "dayjs"
import { formatUnits } from "viem"
import { Copy } from "lucide-react"
import { chainLabelById } from "@/constants/chains"
import { CreateRunModal } from "@/components/runs/create-run-modal"

export default function RunsPage() {
    const router = useRouter()
    const { user } = useAuth()
    const userId = user?.id ?? null
    const { currentOrgId } = useOrgStore()
    const [runs, setRuns] = useState<Run[]>([])
    const [loading, setLoading] = useState(true)
    const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)

    // Effect A: Only handle login redirect
    useEffect(() => {
        if (!userId) {
            router.replace('/login')
        }
    }, [userId, router])

    // Effect B: Only handle data loading based on currentOrgId
    useEffect(() => {
        if (!userId || !currentOrgId) {
            setRuns([])
            setLoading(false)
            return
        }

        let cancelled = false
        setLoading(true)

        const loadRuns = async () => {
            try {
                const runsData: ListRunsResponse = await listRuns(currentOrgId)
                if (cancelled) return
                setRuns(runsData.runs)
            } catch (error) {
                console.error('Failed to load runs:', error)
            } finally {
                if (cancelled) return
                setLoading(false)
            }
        }

        loadRuns()

        return () => {
            cancelled = true
        }
    }, [currentOrgId, userId])

    // Early return for unauthenticated users to prevent flash
    if (!user) {
        return null
    }

    const handleRunCreated = async () => {
        if (!currentOrgId) return
        try {
            const runsData: ListRunsResponse = await listRuns(currentOrgId)
            setRuns(runsData.runs)
        } catch (error) {
            console.error('Failed to reload runs:', error)
        }
    }

    return (
        <Layout>
            <div className="">
                {/* Header / Actions */}
                <div className="h-14 flex items-center justify-between px-4 bg-background">
                    <h1 className="tempo-text-card-title">Runs</h1>
                    <Button
                        onClick={() => setIsCreateDialogOpen(true)}
                        disabled={!currentOrgId}
                        className="h-9 px-4 tempo-btn-primary tempo-text-action"
                    >
                        Create Run
                    </Button>
                </div>

                {!currentOrgId && (
                    <div className="text-center text-muted-foreground py-12">
                        <p className="tempo-text-body">Please select an organization to view runs</p>
                    </div>
                )}

                {currentOrgId && (
                    <div>
                        {/* Title Block */}
                        {/* <div className="h-10 px-4 bg-background flex items-center tempo-t-border rounded-t-xl">
                            <h2 className="text-[13px] font-semibold text-foreground tempo-mono">All Runs</h2>
                        </div> */}

                        {/* Table Block */}
                        <Table className="border-separate border-spacing-0 text-sm">
                            <TableHeader className="[&_tr]:border-none">
                                <TableRow className="hover:bg-transparent border-none">
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] first:rounded-tl-xl last:rounded-tr-xl">Period</TableHead>
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Purpose</TableHead>
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Status</TableHead>
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Paying Wallet</TableHead>
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Chain</TableHead>
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Token</TableHead>
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Total Items</TableHead>
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Total Amount</TableHead>
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] first:rounded-tl-xl last:rounded-tr-xl">Last Updated</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody className="[&_tr]:border-none">
                                {loading ? (
                                    Array.from({ length: 5 }).map((_, index) => (
                                        <TableRow key={index} className="h-12 border-none">
                                            <TableCell className="px-4 border-t border-[var(--tempo-border)] first:rounded-tl-xl last:rounded-tr-xl">
                                                <Skeleton className="h-4 w-[80%]" />
                                            </TableCell>
                                            <TableCell className="px-4 border-t border-[var(--tempo-border)]">
                                                <Skeleton className="h-4 w-[70%]" />
                                            </TableCell>
                                            <TableCell className="px-4 border-t border-[var(--tempo-border)]">
                                                <Skeleton className="h-4 w-[60%]" />
                                            </TableCell>
                                            <TableCell className="px-4 border-t border-[var(--tempo-border)]">
                                                <Skeleton className="h-4 w-[90%]" />
                                            </TableCell>
                                            <TableCell className="px-4 border-t border-[var(--tempo-border)]">
                                                <Skeleton className="h-4 w-[65%]" />
                                            </TableCell>
                                            <TableCell className="px-4 border-t border-[var(--tempo-border)]">
                                                <Skeleton className="h-4 w-[50%]" />
                                            </TableCell>
                                            <TableCell className="px-4 border-t border-[var(--tempo-border)]">
                                                <Skeleton className="h-4 w-[40%]" />
                                            </TableCell>
                                            <TableCell className="px-4 border-t border-[var(--tempo-border)]">
                                                <Skeleton className="h-4 w-[75%]" />
                                            </TableCell>
                                            <TableCell className="px-4 border-t border-[var(--tempo-border)] first:rounded-tl-xl last:rounded-tr-xl">
                                                <Skeleton className="h-4 w-[85%]" />
                                            </TableCell>
                                        </TableRow>
                                    ))
                                ) : runs.length === 0 ? (
                                    <TableRow className="hover:bg-transparent border-none">
                                        <TableCell colSpan={9} className="py-12 text-center text-xs tempo-muted bg-background border-t border-[var(--tempo-border)]">
                                            <div className="space-y-4">
                                                <p>No runs found</p>
                                                <Button
                                                    variant="outline"
                                                    onClick={() => setIsCreateDialogOpen(true)}
                                                    className="h-9 px-4 tempo-btn-secondary tempo-text-action"
                                                >
                                                    Create your first run
                                                </Button>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    runs.map((run, index) => {
                                        const isFirstRow = index === 0
                                        const borderClass = isFirstRow ? "border-t border-[var(--tempo-border)]" : ""

                                        const statusClassName = (() => {
                                            switch (run.status) {
                                                case 'executing':
                                                case 'submitted':
                                                    return 'tempo-status-warning'
                                                case 'settled':
                                                    return 'tempo-status-success'
                                                case 'failed':
                                                    return 'tempo-status-error'
                                                case 'draft':
                                                default:
                                                    return 'tempo-status-neutral'
                                            }
                                        })()

                                        return (
                                            <React.Fragment key={run.id}>
                                                <TableRow
                                                    className={`h-12 hover:bg-muted/80 border-none group cursor-pointer ${isFirstRow ? "rounded-t-xl" : ""}`}
                                                    onClick={() => router.push(`/runs/${run.id}`)}
                                                >
                                                    <TableCell className={`px-4 text-[13px] font-medium tempo-numeric ${borderClass} ${isFirstRow ? "first:rounded-tl-xl last:rounded-tr-xl" : ""}`}>
                                                        {run.period}
                                                    </TableCell>
                                                    <TableCell className={`px-4 text-[13px] font-medium tempo-muted ${borderClass}`}>
                                                        {run.purpose}
                                                    </TableCell>
                                                    <TableCell className={`px-4 ${borderClass}`}>
                                                        <span className={`inline-flex items-center text-[10px] font-medium uppercase tracking-wide ${statusClassName}`}>
                                                            {run.status}
                                                        </span>
                                                    </TableCell>
                                                    <TableCell className={`px-4 ${borderClass}`}>
                                                        {run.walletAddress ? (
                                                            <div className="flex items-center gap-1">
                                                                <span className="text-[13px] tempo-mono tempo-muted">
                                                                    {`${run.walletAddress.slice(0, 6)}…${run.walletAddress.slice(-4)}`}
                                                                </span>
                                                                <button
                                                                    className="inline-flex items-center justify-center w-3 h-3 text-muted-foreground hover:text-foreground opacity-0 group-hover:opacity-100 transition-opacity"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation()
                                                                        navigator.clipboard.writeText(run.walletAddress)
                                                                    }}
                                                                    title="Copy wallet address"
                                                                >
                                                                    <Copy className="w-3 h-3" />
                                                                </button>
                                                            </div>
                                                        ) : (
                                                            <span className="text-[13px] tempo-muted">-</span>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className={`px-4 text-[13px] tempo-muted ${borderClass}`}>
                                                        {chainLabelById[run.chainId] ?? `Chain ${run.chainId}`}
                                                    </TableCell>
                                                    <TableCell className={`px-4 text-[13px] tempo-muted ${borderClass}`}>
                                                        {run.tokenSymbol}
                                                    </TableCell>
                                                    <TableCell className={`px-4 text-[13px] tempo-numeric tempo-muted ${borderClass}`}>
                                                        {run.itemCount ?? 0}
                                                    </TableCell>
                                                    <TableCell className={`px-4 text-[13px] tempo-numeric tempo-muted ${borderClass}`}>
                                                        {`${formatUnits(BigInt(run.totalAmount ?? 0), run.tokenDecimals)} ${run.tokenSymbol}`}
                                                    </TableCell> 
                                                    <TableCell className={`px-4 text-[13px] tempo-numeric font-medium text-foreground ${borderClass} ${isFirstRow ? "first:rounded-tl-xl last:rounded-tr-xl" : ""}`}>
                                                        {dayjs(run.updatedAt).format('YYYY/MM/DD HH:mm')}
                                                    </TableCell>
                                                </TableRow>
                                                {index < runs.length - 1 && (
                                                    <tr>
                                                        <td colSpan={9} className="p-0">
                                                            <div className="tempo-divider-dashed" />
                                                        </td>
                                                    </tr>
                                                )}
                                            </React.Fragment>
                                        )
                                    })
                                )}
                            </TableBody>
                        </Table>
                    </div>
                )}

                <CreateRunModal
                    open={isCreateDialogOpen}
                    onOpenChange={setIsCreateDialogOpen}
                    onSuccess={handleRunCreated}
                />
            </div>
        </Layout>
    )
}
