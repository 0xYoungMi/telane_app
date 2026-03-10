"use client"

import React from "react"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { Layout } from "@/components/layout/layout"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { CopyButton } from "@/components/common/copy-button"

import { listRuns, ListRun, RunsListSort } from "@/lib/api/runs"
import { getOrgHistoricalStats, type OrgHistoricalStatsResponse } from "@/lib/api/org"
import { useOrgStore } from "@/stores/use-org-store"
import { formatUnits } from "viem"
import dayjs from "dayjs"

export default function HomePage() {
    const router = useRouter()
    const [recentRuns, setRecentRuns] = useState<ListRun[]>([])
    const [runsLoading, setRunsLoading] = useState(true)
    const [historicalStats, setHistoricalStats] = useState<OrgHistoricalStatsResponse>({
        totalRuns: 0,
        totalItems: 0,
        totalAmount: '0',
        lastActivity: null,
    })
    const {
        currentOrgId,
        setCurrentOrgId,
        organizations,
    } = useOrgStore()


    // Effect B: Only initialize currentOrgId
    useEffect(() => {
        if (!organizations || organizations.length === 0) {
            return
        }

        if (!currentOrgId) {
            // If zustand has no currentOrgId, select first org
            const firstOrg = organizations[0]
            setCurrentOrgId(firstOrg.id)
        }
    }, [organizations, currentOrgId, setCurrentOrgId])

    // Effect C: Load recent runs based on currentOrgId
    useEffect(() => {
        let isActive = true

        if (!currentOrgId) {
            setRecentRuns([])
            setHistoricalStats({
                totalRuns: 0,
                totalItems: 0,
                totalAmount: '0',
                lastActivity: null,
            })
            setRunsLoading(false)
            return () => {
                isActive = false
            }
        }

        const loadDashboardData = async () => {
            setRunsLoading(true)
            try {
                const [runsData, statsData] = await Promise.all([
                    listRuns(currentOrgId, {
                        limit: 5,
                        sort: RunsListSort.UPDATED_AT_DESC,
                    }),
                    getOrgHistoricalStats(currentOrgId),
                ])
                if (!isActive) return
                setRecentRuns(runsData.runs)
                setHistoricalStats(statsData)
            } catch (error) {
                console.error('Failed to load runs:', error)
                if (!isActive) return
                setRecentRuns([])
                setHistoricalStats({
                    totalRuns: 0,
                    totalItems: 0,
                    totalAmount: '0',
                    lastActivity: null,
                })
            } finally {
                if (!isActive) return
                setRunsLoading(false)
            }
        }

        loadDashboardData()

        return () => {
            isActive = false
        }
    }, [currentOrgId])

    const isEntryLoading = runsLoading
    const totalAmountDisplay = (() => {
        const parsed = Number(historicalStats.totalAmount)
        if (Number.isFinite(parsed)) {
            return `$${parsed.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
        }
        return `$${historicalStats.totalAmount}`
    })()
    const lastActivityDisplay = historicalStats.lastActivity
        ? dayjs(historicalStats.lastActivity).format('YYYY/MM/DD HH:mm')
        : 'Never'

    if (isEntryLoading) {
        return (
            <Layout>
                <div className="">
                    <div className="flex-1">
                        <div className="h-10 flex items-center justify-between px-4 bg-background">
                            <div className="flex items-center gap-2">
                                <span className="text-[13px] tempo-muted font-medium">Name:</span>
                                <Skeleton className="h-4 w-32" />
                            </div>
                            <div className="flex items-center gap-2">
                                <span className="text-[13px] tempo-muted font-medium">Slug:</span>
                                <Skeleton className="h-4 w-24" />
                            </div>
                        </div>
                    </div>

                    {/* Summary Metrics Skeleton */}
                    <div className="min-h-[72px] grid grid-cols-4 gap-6 px-4 bg-background tempo-t-border rounded-t-xl py-3">
                        {[...Array(4)].map((_, i) => (
                            <div key={i} className="bg-background flex flex-col justify-between">
                                <Skeleton className="h-3 w-20" />
                                <Skeleton className={i === 0 || i === 2 ? "h-6 w-16" : "h-4 w-14"} />
                            </div>
                        ))}
                    </div>

                    {/* Recent Runs Ledger Skeleton */}
                    <div>
                        {/* Title Block */}
                        <div className="h-10 px-4 bg-background flex items-center tempo-t-border rounded-t-xl">
                            <h2 className="text-[13px] font-semibold text-foreground tempo-mono">Recent Runs</h2>
                        </div>

                        {/* Table Block */}
                        <Table className="table-fixed border-separate border-spacing-0 text-sm">
                            <TableHeader className="[&_tr]:border-none">
                                <TableRow className="hover:bg-transparent border-none rounded-t-xl">
                                    <TableHead className="w-[24%] px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] first:rounded-tl-xl whitespace-nowrap">Period</TableHead>
                                    <TableHead className="w-[18%] px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] whitespace-nowrap">Status</TableHead>
                                    <TableHead className="w-[20%] px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] whitespace-nowrap text-right">Amount</TableHead>
                                    <TableHead className="w-[14%] px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] whitespace-nowrap text-right">Recipients</TableHead>
                                    <TableHead className="w-[24%] px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] last:rounded-tr-xl whitespace-nowrap text-right">Last Updated</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody className="[&_tr]:border-none">
                                {[...Array(5)].map((_, i) => {
                                    const isFirstRow = i === 0
                                    const skeletonBorderClass = isFirstRow ? "border-t border-[var(--tempo-border)]" : ""

                                    return (
                                        <React.Fragment key={i}>
                                            <TableRow className={`h-12 hover:bg-transparent border-none ${isFirstRow ? "rounded-t-xl" : ""}`}>
                                                <TableCell className={`w-[24%] px-4 ${skeletonBorderClass} ${isFirstRow ? "first:rounded-tl-xl" : ""}`}>
                                                    <Skeleton className="h-4 w-[70%] max-w-full" />
                                                </TableCell>
                                                <TableCell className={`w-[18%] px-4 ${skeletonBorderClass}`}>
                                                    <Skeleton className="h-4 w-[56%] max-w-full" />
                                                </TableCell>
                                                <TableCell className={`w-[20%] px-4 ${skeletonBorderClass}`}>
                                                    <Skeleton className="h-4 w-[60%] max-w-full ml-auto" />
                                                </TableCell>
                                                <TableCell className={`w-[14%] px-4 ${skeletonBorderClass}`}>
                                                    <Skeleton className="h-4 w-[48%] max-w-full ml-auto" />
                                                </TableCell>
                                                <TableCell className={`w-[24%] px-4 ${skeletonBorderClass} ${isFirstRow ? "last:rounded-tr-xl" : ""}`}>
                                                    <Skeleton className="h-4 w-[64%] max-w-full ml-auto" />
                                                </TableCell>
                                            </TableRow>
                                            {i < 4 && (
                                                <tr>
                                                    <td colSpan={5} className="p-0">
                                                        <div className="tempo-divider-dashed" />
                                                    </td>
                                                </tr>
                                            )}
                                        </React.Fragment>
                                    )
                                })}
                            </TableBody>
                        </Table>
                    </div>
                </div>
            </Layout>
        )
    }


    const currentOrg = organizations?.find(org => org.id === currentOrgId)

    return (
        <Layout>
            {/* Dashboard Content */}
            <div className=" ">

                <div className="flex-1">
                    <div className="h-10 flex items-center justify-between px-4 bg-background">
                        <div className="flex items-center gap-2">
                            <span className="text-[13px] tempo-muted font-medium">
                                Name:
                            </span>
                            <span className="text-[13px] font-semibold tempo-mono">
                                {currentOrg ? currentOrg.name : 'Organization'}
                            </span>
                            {currentOrg && (
                                <CopyButton value={currentOrg.name || ""} />
                            )}
                        </div>
                        {currentOrg && (
                            <div className="flex items-center gap-2">
                                <span className="text-[13px] tempo-muted font-medium">
                                    Slug:
                                </span>
                                <span className="text-[13px] font-semibold tempo-mono">
                                    {currentOrg.slug}
                                </span>
                                <CopyButton value={currentOrg.slug || ""} />
                            </div>
                        )}
                    </div>
                </div>


                {/* Summary Metrics */}
                <div className="min-h-[72px] grid grid-cols-4 gap-6 px-4 bg-background tempo-t-border rounded-t-xl py-3">
                    <div className="bg-background flex flex-col justify-between">
                        <div className="tempo-text-field-label">Total Runs</div>
                        <div className="text-[22px] leading-none font-medium tempo-numeric">
                            {historicalStats.totalRuns.toLocaleString()}
                        </div>
                    </div>
                    <div className="bg-background flex flex-col justify-between">
                        <div className="tempo-text-field-label">Total Items</div>
                        <div className="text-[15px] leading-none font-medium tempo-numeric tempo-muted">
                            {historicalStats.totalItems.toLocaleString()}
                        </div>
                    </div>
                    <div className="bg-background flex flex-col justify-between">
                        <div className="tempo-text-field-label">Total Amount</div>
                        <div className="text-[22px] leading-none font-medium tempo-numeric">{totalAmountDisplay}</div>
                    </div>
                    <div className="bg-background flex flex-col justify-between">
                        <div className="tempo-text-field-label">Last Activity</div>
                        <div className="text-[15px] leading-none font-medium tempo-numeric tempo-muted">{lastActivityDisplay}</div>
                    </div>
                </div>

                {/* Recent Runs Ledger */}
                <div >
                    {/* Title Block */}
                    <div className="h-10 px-4 bg-background flex items-center tempo-t-border rounded-t-xl">
                        <h2 className="text-[11px] uppercase tracking-wide tempo-muted">Recent Runs</h2>
                    </div>

                    {/* Table Block */}
                    <Table className="table-fixed border-separate border-spacing-0 text-sm">
                        <TableHeader className="[&_tr]:border-none">
                            <TableRow className="hover:bg-transparent border-none rounded-t-xl">
                                <TableHead className="w-[24%] px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] first:rounded-tl-xl whitespace-nowrap">Period</TableHead>
                                <TableHead className="w-[18%] px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] whitespace-nowrap">Status</TableHead>
                                <TableHead className="w-[20%] px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] whitespace-nowrap text-right">Amount</TableHead>
                                <TableHead className="w-[14%] px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] whitespace-nowrap text-right">Recipients</TableHead>
                                <TableHead className="w-[24%] px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] last:rounded-tr-xl whitespace-nowrap text-right">Last Updated</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody className="[&_tr]:border-none">
                            {/* Spacer Row */}
                            {/* <TableRow className="h-3 hover:bg-transparent border-none">
                                    <TableCell colSpan={6} className="p-0 border-none bg-transparent" />
                                </TableRow> */}

                            {recentRuns.length === 0 ? (
                                <TableRow className="hover:bg-transparent border-none">
                                    <TableCell colSpan={5} className="py-12 text-center text-xs tempo-muted bg-background border-t border-[var(--tempo-border)]">
                                        <span className="text-[12px] tempo-mono tempo-muted">No runs found</span>
                                    </TableCell>
                                </TableRow>
                            ) : (
                                recentRuns.map((run, index) => {
                                    const isFirstRow = index === 0
                                    const borderClass = isFirstRow ? "border-t border-[var(--tempo-border)]" : ""
                                    const statusClassName = (() => {
                                        switch (run.status) {
                                            case 'executing':
                                            case 'submitted':
                                            case 'partial_failed':
                                                return 'tempo-status-warning'
                                            case 'settled':
                                                return 'tempo-status-success'
                                            case 'failed':
                                                return 'tempo-status-error'
                                            case 'ready':
                                            case 'draft':
                                            default:
                                                return 'tempo-status-neutral'
                                        }
                                    })()
                                    const statusLabel = run.status.split('_').join(' ')

                                    return (
                                        <React.Fragment key={run.id}>
                                            <TableRow
                                                className={`h-12 hover:bg-muted/80 border-none group cursor-pointer ${isFirstRow ? "rounded-t-xl" : ""}`}
                                                onClick={() => router.push(`/runs/${run.id}`)}
                                            >
                                                <TableCell className={`w-[24%] px-4 text-[13px] font-medium tempo-numeric ${borderClass} ${isFirstRow ? "first:rounded-tl-xl" : ""}`}>
                                                    <span className="block truncate whitespace-nowrap" title={run.period}>
                                                        {run.period}
                                                    </span>
                                                </TableCell>
                                                <TableCell className={`w-[18%] px-4 ${borderClass}`}>
                                                    <span className={`inline-flex items-center text-[10px] font-medium uppercase tracking-wide whitespace-nowrap ${statusClassName}`}>
                                                        {statusLabel}
                                                    </span>
                                                </TableCell>
                                                <TableCell className={`w-[20%] px-4 tempo-numeric tempo-muted text-right ${borderClass}`}>
                                                    {`${formatUnits(BigInt(run.totalAmount ?? 0), run.tokenDecimals)} ${run.tokenSymbol}`}
                                                </TableCell>
                                                <TableCell className={`w-[14%] px-4 tempo-numeric tempo-muted text-right ${borderClass}`}>
                                                    {run.itemCount ?? 0}
                                                </TableCell>
                                                <TableCell className={`w-[24%] px-4 tempo-numeric text-foreground text-[13px] font-medium text-right whitespace-nowrap ${borderClass} ${isFirstRow ? "last:rounded-tr-xl" : ""}`}>
                                                    {dayjs(run.updatedAt).format('YYYY/MM/DD HH:mm')}
                                                </TableCell>
                                            </TableRow>
                                            {index < recentRuns.length - 1 && (
                                                <tr>
                                                    <td colSpan={5} className="p-0">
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
            </div>
        </Layout>
    )
}
