"use client"

import { useEffect, useState } from "react"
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
            <div className="flex flex-col gap-4 mb-6 sm:flex-row sm:items-center sm:justify-between">
                <h1 className="text-xl font-semibold text-foreground">Runs</h1>
                <Button onClick={() => setIsCreateDialogOpen(true)} disabled={creating || !currentOrgId}>
                    {creating ? 'Creating...' : 'Create Run'}
                </Button>
            </div>

            {!currentOrgId && (
                <div className="text-center text-muted-foreground py-12">
                    <p>Please select an organization to view runs</p>
                </div>
            )}

            {currentOrgId && (
                <div className="border border-border rounded-md">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead
                                    className="w-[140px]"
                                    title="Payroll period identifier, must be unique per org + token + purpose"
                                >
                                    Period
                                </TableHead>
                                <TableHead className="w-[120px]">Purpose</TableHead>
                                <TableHead
                                    className="w-[120px]"
                                    title="Lifecycle: draft → executing → submitted → settled/failed"
                                >
                                    Status
                                </TableHead>
                                <TableHead className="w-[160px]">Paying Wallet</TableHead>
                                <TableHead className="w-[120px]">Chain</TableHead>
                                <TableHead className="w-[100px]">Token</TableHead>
                                <TableHead className="w-[120px]">Total Items</TableHead>
                                <TableHead className="w-[140px]">Total Amount</TableHead>
                                <TableHead className="w-[160px]">Last Updated</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {runs.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={9} className="text-center text-muted-foreground py-12">
                                        <div className="space-y-4">
                                            <p>No runs found</p>
                                            <Button variant="outline" onClick={() => setIsCreateDialogOpen(true)} disabled={creating}>
                                                Create your first run
                                            </Button>
                                        </div>
                                    </TableCell>
                                </TableRow>
                            ) : (
                                runs.map((run) => (
                                    (() => {
                                        const statusClassName = (() => {
                                            switch (run.status) {
                                                case 'executing':
                                                    return 'bg-blue-100 text-blue-700'
                                                case 'submitted':
                                                    return 'border border-border text-foreground'
                                                case 'settled':
                                                    return 'bg-green-100 text-green-700'
                                                case 'failed':
                                                    return 'bg-red-100 text-red-700'
                                                case 'draft':
                                                default:
                                                    return 'bg-muted text-muted-foreground'
                                            }
                                        })()

                                        return (
                                            <TableRow
                                                key={run.id}
                                                className="cursor-pointer hover:bg-muted/50"
                                                onClick={() => router.push(`/runs/${run.id}`)}
                                            >
                                                <TableCell className="text-muted-foreground">{run.period}</TableCell>
                                                <TableCell>{run.purpose}</TableCell>
                                                <TableCell>
                                                    <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${statusClassName}`}>
                                                        {run.status}
                                                    </span>
                                                </TableCell>
                                                <TableCell>
                                                    {run.walletAddress ? (
                                                        <div className="flex items-center gap-1">
                                                            <span className="text-xs text-muted-foreground">
                                                                {`${run.walletAddress.slice(0, 6)}…${run.walletAddress.slice(-4)}`}
                                                            </span>
                                                            <button
                                                                className="inline-flex items-center justify-center w-3 h-3 text-muted-foreground hover:text-foreground"
                                                                onClick={(e) => {
                                                                    e.stopPropagation()
                                                                    navigator.clipboard.writeText(run.walletAddress)
                                                                }}
                                                                title="Copy wallet address"
                                                            >
                                                                <Copy className="w-3 h-3" />
                                                            </button>
                                                        </div>
                                                    ) : null}
                                                </TableCell>
                                                <TableCell>{chainLabelById[run.chainId] ?? `Chain ${run.chainId}`}</TableCell>
                                                <TableCell>{run.tokenSymbol}</TableCell>
                                                <TableCell>{run.itemCount ?? 0}</TableCell>
                                                <TableCell>
                                                    {`${formatUnits(BigInt(run.totalAmount ?? 0), run.tokenDecimals)} ${run.tokenSymbol}`}
                                                </TableCell>
                                                <TableCell>{dayjs(run.updatedAt).format('YYYY/MM/DD HH:mm')}</TableCell>
                                            </TableRow>
                                        )
                                    })()
                                ))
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
        </Layout>
    )
}
