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
import { CreateRunModal } from "@/components/runs/create-run-modal"

export default function RunsPage() {
    const router = useRouter()
    const { user } = useAuth()
    const userId = user?.id ?? null
    const { currentOrgId, organizations } = useOrgStore()
    const [runs, setRuns] = useState<Run[]>([])
    const [loading, setLoading] = useState(true)
    const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)
    const currentOrgRole = (organizations ?? []).find((org) => org.id === currentOrgId)?.role
    const canDraftRun = currentOrgRole === "owner" || currentOrgRole === "member"
    const sortRunsByIndexDesc = (rows: Run[]) => [...rows].sort((a, b) => b.runIndex - a.runIndex)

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
                const sorted = sortRunsByIndexDesc(runsData.runs)
                console.debug("[RunsPage][debug][sorted-runs]", sorted.map((run) => ({
                    id: run.id,
                    runIndex: run.runIndex,
                })))
                setRuns(sorted)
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

    const handleRunCreated = async () => {
        if (!currentOrgId) return
        try {
            const runsData: ListRunsResponse = await listRuns(currentOrgId)
            const sorted = sortRunsByIndexDesc(runsData.runs)
            console.debug("[RunsPage][debug][sorted-runs]", sorted.map((run) => ({
                id: run.id,
                runIndex: run.runIndex,
            })))
            setRuns(sorted)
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
                        disabled={!currentOrgId || !canDraftRun}
                        title={!canDraftRun ? "Only owner/member can create runs" : undefined}
                        className="h-9 px-4 tempo-btn-primary tempo-text-action cursor-pointer"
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
                        <Table className="table-fixed border-separate border-spacing-0 text-sm">
                            <TableHeader className="[&_tr]:border-none">
                                <TableRow className="hover:bg-transparent border-none">
                                    <TableHead className="w-[18%] px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] first:rounded-tl-xl whitespace-nowrap">Period</TableHead>
                                    <TableHead className="w-[17%] px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] whitespace-nowrap">Purpose</TableHead>
                                    <TableHead className="w-[15%] px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] whitespace-nowrap">Status</TableHead>
                                    <TableHead className="w-[10%] px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] whitespace-nowrap">Token</TableHead>
                                    <TableHead className="w-[14%] px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] whitespace-nowrap text-right">Amount</TableHead>
                                    <TableHead className="w-[10%] px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] whitespace-nowrap text-right">Recipients</TableHead>
                                    <TableHead className="w-[16%] px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] last:rounded-tr-xl whitespace-nowrap text-right">Last Updated</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody className="[&_tr]:border-none">
                                {loading ? (
                                    Array.from({ length: 5 }).map((_, index) => {
                                        const isFirstRow = index === 0
                                        const skeletonBorderClass = isFirstRow ? "border-t border-[var(--tempo-border)]" : ""
                                        return (
                                            <React.Fragment key={index}>
                                                <TableRow className={`h-12 hover:bg-transparent border-none ${isFirstRow ? "rounded-t-xl" : ""}`}>
                                                    <TableCell className={`w-[18%] px-4 ${skeletonBorderClass} ${isFirstRow ? "first:rounded-tl-xl" : ""}`}>
                                                        <Skeleton className="h-4 w-[68%] max-w-full" />
                                                    </TableCell>
                                                    <TableCell className={`w-[17%] px-4 ${skeletonBorderClass}`}>
                                                        <Skeleton className="h-4 w-[62%] max-w-full" />
                                                    </TableCell>
                                                    <TableCell className={`w-[15%] px-4 ${skeletonBorderClass}`}>
                                                        <Skeleton className="h-4 w-[52%] max-w-full" />
                                                    </TableCell>
                                                    <TableCell className={`w-[10%] px-4 ${skeletonBorderClass}`}>
                                                        <Skeleton className="h-4 w-[48%] max-w-full" />
                                                    </TableCell>
                                                    <TableCell className={`w-[14%] px-4 ${skeletonBorderClass}`}>
                                                        <Skeleton className="h-4 w-[58%] max-w-full ml-auto" />
                                                    </TableCell>
                                                    <TableCell className={`w-[10%] px-4 ${skeletonBorderClass}`}>
                                                        <Skeleton className="h-4 w-[56%] max-w-full ml-auto" />
                                                    </TableCell>
                                                    <TableCell className={`w-[16%] px-4 ${skeletonBorderClass} ${isFirstRow ? "last:rounded-tr-xl" : ""}`}>
                                                        <Skeleton className="h-4 w-[64%] max-w-full ml-auto" />
                                                    </TableCell>
                                                </TableRow>
                                                {index < 4 && (
                                                    <tr>
                                                        <td colSpan={7} className="p-0">
                                                            <div className="tempo-divider-dashed" />
                                                        </td>
                                                    </tr>
                                                )}
                                            </React.Fragment>
                                        )
                                    })
                                ) : runs.length === 0 ? (
                                    <TableRow className="hover:bg-transparent border-none">
                                        <TableCell colSpan={7} className="py-12 text-center text-[12px] tempo-mono tempo-muted bg-background border-t border-[var(--tempo-border)] first:rounded-tl-xl last:rounded-tr-xl">
                                            <div className="space-y-4">
                                                <p>No runs found</p>
                                                <Button
                                                    variant="outline"
                                                    onClick={() => setIsCreateDialogOpen(true)}
                                                    disabled={!canDraftRun}
                                                    title={!canDraftRun ? "Only owner/member can create runs" : undefined}
                                                    className="h-9 px-4 tempo-btn-secondary tempo-text-action cursor-pointer"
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
                                                case 'partial_failed':
                                                    return 'tempo-status-warning'
                                                case 'settled':
                                                    return 'tempo-status-success'
                                                case 'failed':
                                                    return 'tempo-status-error'
                                                case 'ready':
                                                    return 'tempo-status-neutral'
                                                case 'draft':
                                                default:
                                                    return 'tempo-status-neutral'
                                            }
                                        })()
                                        const statusLabel = run.status
                                            .split('_')
                                            .join(' ')

                                        return (
                                            <React.Fragment key={run.id}>
                                                <TableRow
                                                    className={`h-12 hover:bg-muted/80 border-none group cursor-pointer ${isFirstRow ? "rounded-t-xl" : ""}`}
                                                    onClick={() => router.push(`/runs/${run.id}`)}
                                                >
                                                    <TableCell className={`w-[18%] px-4 text-[13px] font-medium tempo-numeric ${borderClass} ${isFirstRow ? "first:rounded-tl-xl" : ""}`}>
                                                        <span className="block truncate whitespace-nowrap" title={run.period}>
                                                            {run.period}
                                                        </span>
                                                    </TableCell>
                                                    <TableCell className={`w-[17%] px-4 text-[13px] font-medium tempo-muted ${borderClass}`}>
                                                        <span
                                                            className="block truncate whitespace-nowrap"
                                                            title={run.purpose
                                                                .split('_')
                                                                .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
                                                                .join(' ')}
                                                        >
                                                            {run.purpose
                                                                .split('_')
                                                                .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
                                                                .join(' ')}
                                                        </span>
                                                    </TableCell>
                                                    <TableCell className={`w-[15%] px-4 ${borderClass}`}>
                                                        <span className={`inline-flex items-center text-[10px] font-medium uppercase tracking-wide whitespace-nowrap ${statusClassName}`}>
                                                            {statusLabel}
                                                        </span>
                                                    </TableCell>
                                                    <TableCell className={`w-[10%] px-4 text-[13px] tempo-muted ${borderClass}`}>
                                                        {run.tokenSymbol}
                                                    </TableCell>
                                                    <TableCell className={`w-[14%] px-4 text-[13px] tempo-numeric tempo-muted text-right ${borderClass}`}>
                                                        {`${formatUnits(BigInt(run.totalAmount ?? 0), run.tokenDecimals)}`}
                                                    </TableCell> 
                                                    <TableCell className={`w-[10%] px-4 text-[13px] tempo-numeric tempo-muted text-right ${borderClass} whitespace-nowrap`}>
                                                        {run.itemCount ?? 0}
                                                    </TableCell>
                                                    <TableCell className={`w-[16%] px-4 text-[13px] tempo-numeric font-medium text-foreground text-right ${borderClass} ${isFirstRow ? "last:rounded-tr-xl" : ""} whitespace-nowrap`}>
                                                        {dayjs(run.updatedAt).format('YYYY/MM/DD HH:mm')}
                                                    </TableCell>
                                                </TableRow>
                                                {index < runs.length - 1 && (
                                                    <tr>
                                                        <td colSpan={7} className="p-0">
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
