"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Layout } from "@/components/layout/layout"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { listRuns, createRun, Run, ListRunsResponse } from "@/lib/api/runs"
import { useAuth } from "@/components/auth/auth-provider"
import { useOrgStore } from "@/stores/use-org-store"
import dayjs from "dayjs"

export default function RunsPage() {
    const router = useRouter()
    const { user } = useAuth()
    const userId = user?.id ?? null
    const {
        currentOrgId,
        ensureOrganizationsLoaded
    } = useOrgStore()
    const [runs, setRuns] = useState<Run[]>([])
    const [loading, setLoading] = useState(true)
    const [creating, setCreating] = useState(false)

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
                setRuns(runsData.items)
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
        if (!currentOrgId) return

        setCreating(true)
        try {
            // Generate period based on current date (YYYY-MM format)
            const now = new Date()
            // const period = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
            const period = dayjs(now).unix().toString()
            await createRun({
                orgId: currentOrgId,
                period,
                token: 'USDC'
            })
            // Reload runs list
            const runsData: ListRunsResponse = await listRuns(currentOrgId)
            setRuns(runsData.items)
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
            <div className="flex justify-between items-center mb-6">
                <h1 className="text-xl font-semibold text-foreground">Runs</h1>
                <Button onClick={handleCreateRun} disabled={creating || !currentOrgId}>
                    {creating ? 'Creating...' : 'Create Run'}
                </Button>
            </div>

            {!currentOrgId && (
                <div className="text-center text-muted-foreground py-12">
                    <p>Please select an organization to view runs</p>
                </div>
            )}

            {currentOrgId && (
                <div className="border border-border rounded-md min-w-[1200px]">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead className="w-[140px]">Period</TableHead>
                                <TableHead className="w-[100px]">Status</TableHead>
                                <TableHead className="w-[120px]">Total Items</TableHead>
                                <TableHead className="w-[140px]">Total Amount</TableHead>
                                <TableHead className="w-[160px]">Last Updated</TableHead>
                                <TableHead className="w-[120px] text-right">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {runs.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={6} className="text-center text-muted-foreground py-12">
                                        <div className="space-y-4">
                                            <p>No runs found</p>
                                            <Button variant="outline" onClick={handleCreateRun} disabled={creating}>
                                                Create your first run
                                            </Button>
                                        </div>
                                    </TableCell>
                                </TableRow>
                            ) : (
                                runs.map((run) => (
                                    <TableRow key={run.id}>
                                        <TableCell>{run.period}</TableCell>
                                        <TableCell>{run.status}</TableCell>
                                        <TableCell>-</TableCell>
                                        <TableCell>-</TableCell>
                                        <TableCell>{new Date(run.updatedAt).toLocaleDateString()}</TableCell>
                                        <TableCell className="text-right">
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                onClick={() => router.push(`/runs/${run.id}`)}
                                            >
                                                View
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))
                            )}
                        </TableBody>
                    </Table>
                </div>
            )}
        </Layout>
    )
}
