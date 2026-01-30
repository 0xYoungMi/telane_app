"use client"

import { useEffect, useState } from "react"
import { useAuth } from "@/components/auth/auth-provider"
import { Layout } from "@/components/layout/layout"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

import { listRuns, Run } from "@/lib/api/runs"
import { useOrgStore } from "@/stores/use-org-store"
import { OnboardingModal } from "@/components/onboarding/onboarding-modal"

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
                <div className="space-y-6">
                    <div className="flex justify-between items-center">
                        <div>
                            <h1 className="text-xl font-bold text-foreground">
                                {currentOrg ? currentOrg.name : 'Organization'}
                            </h1>
                            {currentOrg && (
                                <div className="flex items-center gap-2 mt-1">
                                    <span className="text-[10px] tempo-mono tempo-muted">
                                        {currentOrg.id}
                                    </span>
                                    <span className="text-[10px] uppercase tracking-wider tempo-muted px-1.5 py-0.5 rounded-sm bg-muted/40">
                                        {currentOrg.slug}
                                    </span>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Summary Cards */}
                    <div className="grid grid-cols-4 gap-6">
                        <Card className="shadow-none rounded-xl tempo-border bg-background">
                            <CardHeader className="pb-2">
                                <CardTitle className="text-[10px] uppercase tracking-wider tempo-muted font-medium">Total Runs</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold tempo-numeric">0</div>
                            </CardContent>
                        </Card>
                        <Card className="shadow-none rounded-xl tempo-border bg-background">
                            <CardHeader className="pb-2">
                                <CardTitle className="text-[10px] uppercase tracking-wider tempo-muted font-medium">Total Items</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold tempo-numeric">0</div>
                            </CardContent>
                        </Card>
                        <Card className="shadow-none rounded-xl tempo-border bg-background">
                            <CardHeader className="pb-2">
                                <CardTitle className="text-[10px] uppercase tracking-wider tempo-muted font-medium">Total Amount</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold tempo-numeric">$0</div>
                            </CardContent>
                        </Card>
                        <Card className="shadow-none rounded-xl tempo-border bg-background">
                            <CardHeader className="pb-2">
                                <CardTitle className="text-[10px] uppercase tracking-wider tempo-muted font-medium">Last Activity</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="text-sm tempo-muted tempo-numeric">Never</div>
                            </CardContent>
                        </Card>
                    </div>

                    {/* Recent Runs Table */}
                    <Card className="shadow-none rounded-xl tempo-border bg-background">
                        <CardHeader className="border-b tempo-border pb-4">
                            <CardTitle className="text-sm font-bold">Recent Runs</CardTitle>
                        </CardHeader>
                        <CardContent className="p-0">
                            <Table>
                                <TableHeader>
                                    <TableRow className="hover:bg-transparent border-b tempo-border">
                                        <TableHead className="h-10 text-[10px] uppercase tracking-wider tempo-muted pl-6">Period</TableHead>
                                        <TableHead className="h-10 text-[10px] uppercase tracking-wider tempo-muted">Status</TableHead>
                                        <TableHead className="h-10 text-[10px] uppercase tracking-wider tempo-muted">Total Items</TableHead>
                                        <TableHead className="h-10 text-[10px] uppercase tracking-wider tempo-muted">Total Amount</TableHead>
                                        <TableHead className="h-10 text-[10px] uppercase tracking-wider tempo-muted">Last Updated</TableHead>
                                        <TableHead className="h-10 text-[10px] uppercase tracking-wider tempo-muted text-right pr-6">Actions</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {recentRuns.length === 0 ? (
                                        <TableRow className="hover:bg-transparent">
                                            <TableCell colSpan={6} className="text-center text-xs tempo-muted py-12">
                                                No runs found
                                            </TableCell>
                                        </TableRow>
                                    ) : (
                                        recentRuns.map((run) => (
                                            <TableRow key={run.id} className="hover:bg-muted/40 border-b tempo-border text-sm">
                                                <TableCell className="pl-6 font-medium tempo-numeric">{run.period}</TableCell>
                                                <TableCell>
                                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-muted text-muted-foreground uppercase tracking-wide">
                                                        {run.status}
                                                    </span>
                                                </TableCell>
                                                <TableCell className="tempo-numeric text-muted-foreground">-</TableCell>
                                                <TableCell className="tempo-numeric text-muted-foreground">-</TableCell>
                                                <TableCell className="tempo-numeric text-muted-foreground">{new Date(run.updatedAt).toLocaleDateString()}</TableCell>
                                                <TableCell className="text-right pr-6">
                                                    <Button variant="ghost" size="sm" className="h-7 text-xs px-2 hover:bg-muted">
                                                        View
                                                    </Button>
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    )}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>


                    <OnboardingModal
                        open={shouldShowOnboarding ?? false}
                        onClose={() => setOnboardingDismissed(true)}
                        onFinished={async () => { await refreshOrganizations() }}
                    />


                </div>
            </Layout>
    )
}
