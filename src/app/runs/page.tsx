"use client"

import React, { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Layout } from "@/components/layout/layout"
import { Button } from "@/components/ui/button"
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { listRuns, createRun, listSupportedTokens, Run, ListRunsResponse, SupportedToken, PayrollRunPurpose } from "@/lib/api/runs"
import { useAuth } from "@/components/auth/auth-provider"
import { useOrgStore } from "@/stores/use-org-store"
import dayjs from "dayjs"
import { formatUnits } from "viem"
import { Copy } from "lucide-react"
import { useConnection } from "wagmi"
import { chainLabelById } from "@/constants/chains"

export default function RunsPage() {
    const router = useRouter()
    const { user } = useAuth()
    const userId = user?.id ?? null
    const {
        currentOrgId,
        ensureOrganizationsLoaded
    } = useOrgStore()
    const { address, chainId } = useConnection()
    const [runs, setRuns] = useState<Run[]>([])
    const [loading, setLoading] = useState(true)
    const [creating, setCreating] = useState(false)
    const [supportedTokens, setSupportedTokens] = useState<SupportedToken[]>([])
    const [selectedTokenKey, setSelectedTokenKey] = useState('')
    const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)
    const [selectedPurpose, setSelectedPurpose] = useState<PayrollRunPurpose>(PayrollRunPurpose.SALARY)
    const [periodInput, setPeriodInput] = useState('')

    // Effect A: Only handle login redirect
    useEffect(() => {
        if (!userId) {
            router.replace('/login')
        }
    }, [userId, router])

    // Effect C: Ensure organizations are loaded
    useEffect(() => {
        if (userId) {
            ensureOrganizationsLoaded()
        }
    }, [userId, ensureOrganizationsLoaded])

    // Effect D: Load supported tokens
    useEffect(() => {
        let cancelled = false

        const loadSupportedTokens = async () => {
            try {
                const tokens = await listSupportedTokens()
                if (cancelled) return
                setSupportedTokens(tokens)
            } catch (error) {
                console.error('Failed to load supported tokens:', error)
            }
        }

        loadSupportedTokens()

        return () => {
            cancelled = true
        }
    }, [])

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

    const handleCreateRun = async () => {
        if (!currentOrgId || !address || !chainId) return

        const selectedToken = supportedTokens.find(
            (token) => `${token.chainId}:${token.address}` === selectedTokenKey
        )

        if (!selectedToken) return

        setCreating(true)
        try {
            await createRun({
                orgId: currentOrgId,
                period: periodInput,
                purpose: selectedPurpose,
                chainId: chainId,
                tokenAddress: selectedToken.address,
                walletAddress: address
            })
            // Reload runs list
            const runsData: ListRunsResponse = await listRuns(currentOrgId)
            setRuns(runsData.runs)
            setIsCreateDialogOpen(false)
        } catch (error) {
            console.error('Failed to create run:', error)
        } finally {
            setCreating(false)
        }
    }

    if (loading) {
        return (
            <Layout>
                <div className="flex items-center justify-center h-64">
                    <div>Loading...</div>
                </div>
            </Layout>
        )
    }

    return (
        <Layout>
            <div className="">
                {/* Header / Actions */}
                <div className="h-14 flex items-center justify-between px-4 bg-background">
                    <h1 className="tempo-text-card-title">Runs</h1>
                    <Button
                        onClick={() => setIsCreateDialogOpen(true)}
                        disabled={creating || !currentOrgId}
                        className="h-9 px-4 tempo-btn-primary tempo-text-action"
                    >
                        {creating ? 'Creating...' : 'Create Run'}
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
                        <div className="h-10 px-4 bg-background flex items-center tempo-t-border rounded-t-xl">
                            <h2 className="text-[13px] font-semibold text-foreground tempo-mono">All Runs</h2>
                        </div>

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
                                {runs.length === 0 ? (
                                    <TableRow className="hover:bg-transparent border-none">
                                        <TableCell colSpan={9} className="py-12 text-center text-xs tempo-muted bg-background border-t border-[var(--tempo-border)]">
                                            <div className="space-y-4">
                                                <p>No runs found</p>
                                                <Button
                                                    variant="outline"
                                                    onClick={() => setIsCreateDialogOpen(true)}
                                                    disabled={creating}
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

                <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
                    <DialogContent className="sm:max-w-md">
                        <DialogHeader>
                            <DialogTitle>Create Run</DialogTitle>
                        </DialogHeader>
                        <div className="space-y-4">
                            <div className="space-y-2">
                                <label className="text-sm font-medium text-foreground">Period</label>
                                <input
                                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-sm"
                                    value={periodInput}
                                    onChange={(event) => setPeriodInput(event.target.value)}
                                    placeholder="e.g. 2026-01 (Payroll period)"
                                />
                            </div>
                            <div className="space-y-2">
                                <label className="text-sm font-medium text-foreground">Purpose</label>
                                <select
                                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-sm"
                                    value={selectedPurpose}
                                    onChange={(event) => setSelectedPurpose(event.target.value as PayrollRunPurpose)}
                                >
                                    {Object.values(PayrollRunPurpose).map((purpose) => (
                                        <option key={purpose} value={purpose}>
                                            {purpose}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div className="space-y-2">
                                <label className="text-sm font-medium text-foreground">Token</label>
                                <select
                                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-sm"
                                    value={selectedTokenKey}
                                    onChange={(event) => setSelectedTokenKey(event.target.value)}
                                >
                                    <option value="">Select token</option>
                                    {supportedTokens
                                        .filter((token) => token.chainId === chainId)
                                        .map((token) => (
                                            <option key={`${token.chainId}:${token.address}`} value={`${token.chainId}:${token.address}`}>
                                                {token.symbol}
                                            </option>
                                        ))}
                                </select>
                                {/* TODO: replace with wallet chainId */}
                            </div>
                        </div>
                        <DialogFooter>
                            <Button variant="outline" onClick={() => setIsCreateDialogOpen(false)} disabled={creating}>
                                Cancel
                            </Button>
                            <Button onClick={handleCreateRun} disabled={creating || !currentOrgId || !selectedTokenKey || !periodInput.trim()}>
                                {creating ? 'Creating...' : 'Create Run'}
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            </div>
        </Layout>
    )
}
