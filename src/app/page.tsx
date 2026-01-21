"use client"

import { useEffect, useState } from "react"
import { useChainId, useConnection } from "wagmi"
import { useAuth } from "@/components/auth/auth-provider"
import { Layout } from "@/components/layout/layout"
import { OnboardingModal } from "@/components/onboarding/onboarding-modal"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { hasBoundWallet, Organization } from "@/lib/api/org"
import { listRuns, Run } from "@/lib/api/runs"
import { useOrgStore } from "@/stores/use-org-store"
import { useWalletBindStore } from "@/stores/use-wallet-bind-store"

export default function HomePage() {
    const { user, loading: authLoading } = useAuth()
    const { address } = useConnection()
    const chainId = useChainId()
    const [userId, setUserId] = useState<string | null>(null)
    const [loading, setLoading] = useState(true)
    const [recentRuns, setRecentRuns] = useState<Run[]>([])
    const [walletVerified, setWalletVerified] = useState<boolean | null>(null)
    const {
        currentOrgId,
        setCurrentOrgId,
        organizations,
        organizationsLoaded,
        ensureOrganizationsLoaded,
        refreshOrganizations
    } = useOrgStore()
    const { openBindModal } = useWalletBindStore()

    useEffect(() => {
        if (!authLoading && user) {
            setUserId(user.id)
        }
    }, [authLoading, user])

    // Effect A: Only ensure organizations are loaded
    useEffect(() => {
        if (!userId) {
            return
        }

        const loadData = async () => {
            try {
                await ensureOrganizationsLoaded()
            } finally {
                setLoading(false)
            }
        }

        loadData()
    }, [userId, ensureOrganizationsLoaded])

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

    const handleOrganizationCreated = async (newOrg: Organization) => {
        console.log('Organization created:', newOrg)

        // Re-fetch the organizations list to ensure we have the latest data
        try {
            await refreshOrganizations()
            console.log('Re-fetched organizations')

            // Set the newly created organization as current
            setCurrentOrgId(newOrg.id)
        } catch (error) {
            console.error('Failed to re-fetch organizations after creation:', error)
            // Set the newly created organization as current anyway
            setCurrentOrgId(newOrg.id)
        }
    }

    // Effect C: Load recent runs based on currentOrgId
    useEffect(() => {
        console.log('Loading runs for org:', currentOrgId)
        if (!currentOrgId) {
            setRecentRuns([])
            return
        }

        setRecentRuns([])

        const loadRuns = async () => {
            try {
                const runsData = await listRuns(currentOrgId)
                console.log('Runs loaded:', runsData)
                setRecentRuns(runsData.runs)
            } catch (error) {
                console.error('Failed to load runs:', error)
                setRecentRuns([])
            }
        }

        loadRuns()
    }, [currentOrgId])

    useEffect(() => {
        if (!currentOrgId || !address || !chainId) {
            setWalletVerified(null)
            return
        }

        let isActive = true

        const loadWalletStatus = async () => {
            try {
                const verified = await hasBoundWallet(currentOrgId, chainId, address)
                if (isActive) {
                    setWalletVerified(verified)
                }
            } catch (error) {
                console.error('Failed to load wallet status:', error)
                if (isActive) {
                    setWalletVerified(null)
                }
            }
        }

        loadWalletStatus()

        return () => {
            isActive = false
        }
    }, [currentOrgId, address, chainId])

    useEffect(() => {
        if (typeof window === "undefined") return

        const handleWalletBound = (event: Event) => {
            const customEvent = event as CustomEvent<{ orgId?: string }>
            if (customEvent.detail?.orgId && customEvent.detail.orgId !== currentOrgId) {
                return
            }

            setWalletVerified(true)
        }

        window.addEventListener("walletBound", handleWalletBound)
        return () => {
            window.removeEventListener("walletBound", handleWalletBound)
        }
    }, [currentOrgId])

    if (loading) {
        return (
            <Layout>
                <div className="flex items-center justify-center h-64">
                    <div>Loading...</div>
                </div>
            </Layout>
        )
    }


    const currentOrg = organizations?.find(org => org.id === currentOrgId)
    const shouldShowBindPrompt = Boolean(
        currentOrgId &&
        address &&
        chainId &&
        walletVerified === false
    )

    return (
        authLoading
            ? <Layout>
                <div className="p-8 text-sm text-muted-foreground">Loading...</div>
            </Layout>
            : <Layout>
                {/* Dashboard Content */}
                <div className="space-y-6">
                    {shouldShowBindPrompt && currentOrgId && (
                        <Card className="border-dashed">
                            <CardHeader className="pb-2">
                                <CardTitle className="text-sm font-medium">Bind Wallet</CardTitle>
                            </CardHeader>
                            <CardContent className="flex flex-col gap-3">
                                <p className="text-sm text-muted-foreground">
                                    This wallet will be used to sign payroll executions.
                                </p>
                                <div>
                                    <Button onClick={() => openBindModal(currentOrgId)}>Bind Wallet</Button>
                                </div>
                            </CardContent>
                        </Card>
                    )}
                    <div className="flex justify-between items-center">
                        <div>
                            <h1 className="text-xl font-semibold text-foreground">
                                {currentOrg ? `${currentOrg.name} Dashboard` : 'Organization Dashboard'}
                            </h1>
                            {currentOrg && (
                                <p className="text-sm text-muted-foreground mt-1">
                                    Organization ID: {currentOrg.id} • Slug: {currentOrg.slug}
                                </p>
                            )}
                        </div>
                    </div>

                    {/* Summary Cards */}
                    <div className="grid grid-cols-4 gap-6">
                        <Card>
                            <CardHeader className="pb-2">
                                <CardTitle className="text-sm font-medium">Total Runs</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold">0</div>
                            </CardContent>
                        </Card>
                        <Card>
                            <CardHeader className="pb-2">
                                <CardTitle className="text-sm font-medium">Total Items</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold">0</div>
                            </CardContent>
                        </Card>
                        <Card>
                            <CardHeader className="pb-2">
                                <CardTitle className="text-sm font-medium">Total Amount</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold">$0</div>
                            </CardContent>
                        </Card>
                        <Card>
                            <CardHeader className="pb-2">
                                <CardTitle className="text-sm font-medium">Last Activity</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="text-sm text-muted-foreground">Never</div>
                            </CardContent>
                        </Card>
                    </div>

                    {/* Recent Runs Table */}
                    <Card>
                        <CardHeader>
                            <CardTitle>Recent Runs</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Period</TableHead>
                                        <TableHead>Status</TableHead>
                                        <TableHead>Total Items</TableHead>
                                        <TableHead>Total Amount</TableHead>
                                        <TableHead>Last Updated</TableHead>
                                        <TableHead className="text-right">Actions</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {recentRuns.length === 0 ? (
                                        <TableRow>
                                            <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                                                No runs found
                                            </TableCell>
                                        </TableRow>
                                    ) : (
                                        recentRuns.map((run) => (
                                            <TableRow key={run.id}>
                                                <TableCell>{run.period}</TableCell>
                                                <TableCell>{run.status}</TableCell>
                                                <TableCell>-</TableCell>
                                                <TableCell>-</TableCell>
                                                <TableCell>{new Date(run.updatedAt).toLocaleDateString()}</TableCell>
                                                <TableCell className="text-right">
                                                    <Button variant="outline" size="sm">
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
                </div>

                {/* Onboarding Modal - Show when user exists but no organizations */}
                {user && !authLoading && organizationsLoaded && organizations?.length === 0 && (
                    <OnboardingModal onOrganizationCreated={handleOrganizationCreated} />
                )}
            </Layout>
    )
}
