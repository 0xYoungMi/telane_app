"use client"

import React from "react"
import { useEffect, useState } from "react"
import { useAuth } from "@/components/auth/auth-provider"
import { Layout } from "@/components/layout/layout"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Copy } from "lucide-react"

import { listRuns, Run, PayrollRunStatus } from "@/lib/api/runs"
import { useOrgStore } from "@/stores/use-org-store"
import { OnboardingModal } from "@/components/onboarding/onboarding-modal"
import { useBillingStore } from "@/stores/use-billing-store"

export default function HomePage() {
    const { loading: authLoading } = useAuth()

    const [recentRuns, setRecentRuns] = useState<Run[]>([])
    const {
        currentOrgId,
        setCurrentOrgId,
        organizations,
        organizationsLoaded,
        refreshOrganizations
    } = useOrgStore()

    const [onboardingDismissed, setOnboardingDismissed] = useState(false)
    const { billingSnapshot } = useBillingStore()

    useEffect(() => {
        console.log('billingSnapshot', billingSnapshot)
    }, [billingSnapshot])

    const shouldShowOnboarding =
        !onboardingDismissed
        && organizationsLoaded
        && (!organizations || organizations.length === 0)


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
        console.log('Loading runs for org:', currentOrgId)
        let isActive = true

        const setRunsSafely = (runs: Run[]) => {
            setTimeout(() => {
                if (isActive) {
                    setRecentRuns(runs)
                }
            }, 0)
        }

        if (!currentOrgId) {
            setRunsSafely([])
            return () => {
                isActive = false
            }
        }

        const loadRuns = async () => {
            try {
                const runsData = await listRuns(currentOrgId)
                console.log('Runs loaded:', runsData)
                setRunsSafely(runsData.runs)
            } catch (error) {
                console.error('Failed to load runs:', error)
                setRunsSafely([])
            }
        }

        loadRuns()

        return () => {
            isActive = false
        }
    }, [currentOrgId])

    if (!organizationsLoaded) {
        return (
            <Layout>
                <div className="flex items-center justify-center h-64">
                    <div>Loading...</div>
                </div>
            </Layout>
        )
    }


    const currentOrg = organizations?.find(org => org.id === currentOrgId)

    return (
        authLoading
            ? <Layout>
                <div className="p-8 text-sm text-muted-foreground">Loading...</div>
            </Layout>
            : <Layout>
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
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-4 w-4 cursor-pointer"
                                        onClick={() => {
                                            navigator.clipboard.writeText(currentOrg.name || "")
                                        }}
                                    >
                                        <Copy className="h-3 w-3" />
                                    </Button>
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
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-4 w-4 cursor-pointer"
                                        onClick={() => {
                                            navigator.clipboard.writeText(currentOrg.slug || "")
                                        }}
                                    >
                                        <Copy className="h-3 w-3" />
                                    </Button>
                                </div>
                            )}
                        </div>
                    </div>


                    {/* Summary Metrics */}
                    <div className="h-10 grid grid-cols-4 gap-10 px-4 bg-background tempo-t-border items-center rounded-t-xl">
                        <div className="bg-background flex items-center justify-between">
                            <div className="tempo-text-field-label">Total Runs</div>
                            <div className="text-[13px] font-medium tempo-numeric">0</div>
                        </div>
                        <div className="bg-background flex items-center justify-between">
                            <div className="tempo-text-field-label">Total Items</div>
                            <div className="text-[13px] font-medium tempo-numeric">0</div>
                        </div>
                        <div className="bg-background flex items-center justify-between">
                            <div className="tempo-text-field-label">Total Amount</div>
                            <div className="text-[13px] font-medium tempo-numeric">$0</div>
                        </div>
                        <div className="bg-background flex items-center justify-between">
                            <div className="tempo-text-field-label">Last Activity</div>
                            <div className="text-[13px] font-medium tempo-numeric tempo-muted">Never</div>
                        </div>
                    </div>

                    {/* Recent Runs Ledger */}
                    <div >
                        {/* Title Block */}
                        <div className="h-10 px-4 bg-background flex items-center tempo-t-border rounded-t-xl">
                            <h2 className="text-[13px] font-semibold text-foreground tempo-mono">Recent Runs</h2>
                        </div>

                        {/* Table Block */}
                        <Table className="border-separate border-spacing-0 text-sm">
                            <TableHeader className="[&_tr]:border-none">
                                <TableRow className="hover:bg-transparent border-none rounded-t-xl">
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] first:rounded-tl-xl last:rounded-tr-xl">Period</TableHead>
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Status</TableHead>
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Total Items</TableHead>
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Total Amount</TableHead>
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] first:rounded-tl-xl last:rounded-tr-xl">Last Updated</TableHead>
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
                                            No runs found
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    recentRuns.map((run, index) => {
                                        const isFirstRow = index === 0
                                        const borderClass = isFirstRow ? "border-t border-[var(--tempo-border)]" : ""

                                        return (
                                            <React.Fragment key={run.id}>
                                                <TableRow className={`h-12 hover:bg-muted/80 border-none group cursor-pointer ${isFirstRow ? "rounded-t-xl" : ""}`}>
                                                    <TableCell className={`px-4 text-[13px] font-medium tempo-numeric ${borderClass} ${isFirstRow ? "first:rounded-tl-xl last:rounded-tr-xl" : ""}`}>
                                                        {run.period}
                                                    </TableCell>
                                                    <TableCell className={`px-4 ${borderClass}`}>
                                                        <span className={`inline-flex items-center text-[10px] font-medium uppercase tracking-wide ${run.status === PayrollRunStatus.SETTLED ? 'tempo-status-success' :
                                                            run.status === PayrollRunStatus.FAILED ? 'tempo-status-error' :
                                                                (run.status === PayrollRunStatus.EXECUTING || run.status === PayrollRunStatus.SUBMITTED) ? 'tempo-status-warning' :
                                                                    'tempo-status-neutral'
                                                            }`}>
                                                            {run.status}
                                                        </span>
                                                    </TableCell>
                                                    <TableCell className={`px-4 tempo-numeric tempo-muted ${borderClass}`}>
                                                        -
                                                    </TableCell>
                                                    <TableCell className={`px-4 tempo-numeric tempo-muted ${borderClass}`}>
                                                        -
                                                    </TableCell>
                                                    <TableCell className={`px-4 tempo-numeric text-foreground text-[13px] font-medium ${borderClass} ${isFirstRow ? "first:rounded-tl-xl last:rounded-tr-xl" : ""}`}>
                                                        {new Date(run.updatedAt).toLocaleDateString()}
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


                    <OnboardingModal
                        // open={true}
                        open={shouldShowOnboarding ?? false}
                        onClose={() => setOnboardingDismissed(true)}
                        onFinished={async () => { await refreshOrganizations() }}
                    />


                </div>
            </Layout>
    )
}
