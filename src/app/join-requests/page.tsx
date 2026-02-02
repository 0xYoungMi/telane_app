"use client"

import React, { useState, useEffect, useCallback } from "react"
import { Layout } from "@/components/layout/layout"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { FileText, Loader2, Check, X, Ban } from "lucide-react"
import { JoinOrgModal } from "@/components/orgs/join-org-modal"
import {
    listMyJoinRequests,
    listOrgJoinRequests,
    cancelJoinRequest,
    approveJoinRequest,
    rejectJoinRequest,
    JoinRequestResponse
} from "@/lib/api/org"
import { useOrgStore } from "@/stores/use-org-store"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"

export default function JoinRequestsPage() {
    const { currentOrgId } = useOrgStore()
    const [isJoinModalOpen, setIsJoinModalOpen] = useState(false)

    // Requester State
    const [myRequests, setMyRequests] = useState<JoinRequestResponse[]>([])
    const [loadingMyRequests, setLoadingMyRequests] = useState(true)
    const [actionInProgress, setActionInProgress] = useState<string | null>(null)

    // Approver State
    const [orgRequests, setOrgRequests] = useState<JoinRequestResponse[]>([])
    const [loadingOrgRequests, setLoadingOrgRequests] = useState(false)
    const [showIncomingRequests, setShowIncomingRequests] = useState(false)

    const openJoinModal = () => {
        setIsJoinModalOpen(true)
    }

    // Fetch My Requests
    const fetchMyRequests = useCallback(async () => {
        setLoadingMyRequests(true)
        try {
            const res = await listMyJoinRequests()
            setMyRequests(res.items)
        } catch (error) {
            console.error("Failed to fetch my join requests:", error)
        } finally {
            setLoadingMyRequests(false)
        }
    }, [])

    // Fetch Org Requests (Incoming)
    const fetchOrgRequests = useCallback(async () => {
        if (!currentOrgId) {
            setShowIncomingRequests(false)
            return
        }

        setLoadingOrgRequests(true)
        try {
            const res = await listOrgJoinRequests(currentOrgId)
            setOrgRequests(res.items)
            setShowIncomingRequests(true) // Show section if API succeeds
        } catch (error) {
            // Assume 403/401 means not owner/admin, so hide section
            console.error("Failed to fetch org join requests (likely not owner):", error)
            setShowIncomingRequests(false)
        } finally {
            setLoadingOrgRequests(false)
        }
    }, [currentOrgId])

    // Initial Load
    useEffect(() => {
        fetchMyRequests()
    }, [fetchMyRequests])

    // Load Org Requests when current org changes
    useEffect(() => {
        fetchOrgRequests()
    }, [fetchOrgRequests])

    // Refresh my requests when modal closes (assuming potential new request)
    useEffect(() => {
        if (!isJoinModalOpen) {
            fetchMyRequests()
        }
    }, [isJoinModalOpen, fetchMyRequests])

    // Actions
    const handleCancel = async (id: string) => {
        if (actionInProgress) return
        setActionInProgress(id)
        try {
            await cancelJoinRequest(id)
            await fetchMyRequests()
        } catch (error) {
            console.error("Failed to cancel request:", error)
        } finally {
            setActionInProgress(null)
        }
    }

    const handleApprove = async (id: string) => {
        if (actionInProgress) return
        setActionInProgress(id)
        try {
            await approveJoinRequest(id)
            await fetchOrgRequests()
        } catch (error) {
            console.error("Failed to approve request:", error)
        } finally {
            setActionInProgress(null)
        }
    }

    const handleReject = async (id: string) => {
        if (actionInProgress) return
        setActionInProgress(id)
        try {
            // TODO: Add support for rejection reason if needed
            await rejectJoinRequest(id, { reason: "Rejected by owner" })
            await fetchOrgRequests()
        } catch (error) {
            console.error("Failed to reject request:", error)
        } finally {
            setActionInProgress(null)
        }
    }

    const formatDate = (dateString: string) => {
        return new Date(dateString).toLocaleDateString(undefined, {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        })
    }

    const StatusBadge = ({ status }: { status: string }) => {
        const styles = {
            pending: "bg-yellow-100 text-yellow-800 border-yellow-200",
            approved: "bg-green-100 text-green-800 border-green-200",
            rejected: "bg-red-100 text-red-800 border-red-200",
            cancelled: "bg-gray-100 text-gray-800 border-gray-200",
        }
        const style = styles[status as keyof typeof styles] || styles.cancelled

        return (
            <span className={cn("px-2 py-0.5 rounded-full text-xs font-medium border", style)}>
                {status.charAt(0).toUpperCase() + status.slice(1)}
            </span>
        )
    }

    return (
        <Layout>
            <div className="space-y-8">
                {/* Page Title Area */}
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight text-foreground">Join Requests</h1>
                    <p className="text-sm text-muted-foreground mt-1">
                        Manage organization join requests and applications
                    </p>
                </div>

                {/* My Join Requests Section */}
                <Card className="w-full shadow-sm border tempo-border bg-background">
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 p-6 border-b tempo-border">
                        <CardTitle className="tempo-text-card-title text-base">My Join Requests</CardTitle>
                        <Button
                            className="h-9 px-4 tempo-btn-primary tempo-text-action"
                            onClick={openJoinModal}
                        >
                            Request to Join Organization
                        </Button>
                    </CardHeader>

                    <CardContent className="p-0">
                        {loadingMyRequests ? (
                            <div className="flex justify-center items-center py-12">
                                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                            </div>
                        ) : myRequests.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-16 text-center">
                                <div className="rounded-full bg-muted/30 p-4 mb-4">
                                    <FileText className="h-8 w-8 text-muted-foreground/50" />
                                </div>
                                <h3 className="text-sm font-medium text-foreground mb-1">
                                    No join requests yet
                                </h3>
                                <p className="text-sm text-muted-foreground max-w-sm mb-6">
                                    You haven&apos;t requested to join any organization
                                </p>
                                <Button
                                    variant="outline"
                                    className="h-9 px-4 tempo-text-action hover:bg-muted/50"
                                    onClick={openJoinModal}
                                >
                                    Request to Join Organization
                                </Button>
                            </div>
                        ) : (
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Organization ID</TableHead>
                                        <TableHead>Status</TableHead>
                                        <TableHead>Submitted At</TableHead>
                                        <TableHead className="text-right">Actions</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {myRequests.map((req) => (
                                        <TableRow key={req.id}>
                                            <TableCell className="font-mono text-xs">{req.orgId}</TableCell>
                                            <TableCell><StatusBadge status={req.status} /></TableCell>
                                            <TableCell className="text-xs text-muted-foreground">{formatDate(req.createdAt)}</TableCell>
                                            <TableCell className="text-right">
                                                {req.status === 'pending' && (
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        disabled={actionInProgress === req.id}
                                                        onClick={() => handleCancel(req.id)}
                                                        className="h-8 px-2 text-muted-foreground hover:text-red-600"
                                                    >
                                                        {actionInProgress === req.id ? (
                                                            <Loader2 className="h-4 w-4 animate-spin" />
                                                        ) : (
                                                            <Ban className="h-4 w-4 mr-1" />
                                                        )}
                                                        Cancel
                                                    </Button>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        )}
                    </CardContent>
                </Card>

                {/* Incoming Requests Section (Approver) */}
                {showIncomingRequests && (
                    <Card className="w-full shadow-sm border tempo-border bg-background">
                        <CardHeader className="flex flex-row items-center justify-between space-y-0 p-6 border-b tempo-border">
                            <CardTitle className="tempo-text-card-title text-base">
                                Incoming Requests {currentOrgId ? `for Current Organization` : ''}
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="p-0">
                            {loadingOrgRequests ? (
                                <div className="flex justify-center items-center py-12">
                                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                                </div>
                            ) : orgRequests.length === 0 ? (
                                <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground text-sm">
                                    <p>No incoming requests found for this organization.</p>
                                </div>
                            ) : (
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Requester ID</TableHead>
                                            <TableHead>Message</TableHead>
                                            <TableHead>Status</TableHead>
                                            <TableHead>Submitted At</TableHead>
                                            <TableHead className="text-right">Actions</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {orgRequests.map((req) => (
                                            <TableRow key={req.id}>
                                                <TableCell className="font-mono text-xs max-w-[150px] truncate" title={req.requesterUserId}>
                                                    {req.requesterUserId}
                                                </TableCell>
                                                <TableCell className="max-w-[200px] truncate text-xs" title={req.message || ''}>
                                                    {req.message || <span className="text-muted-foreground italic">No message</span>}
                                                </TableCell>
                                                <TableCell><StatusBadge status={req.status} /></TableCell>
                                                <TableCell className="text-xs text-muted-foreground">{formatDate(req.createdAt)}</TableCell>
                                                <TableCell className="text-right">
                                                    {req.status === 'pending' && (
                                                        <div className="flex justify-end gap-2">
                                                            <Button
                                                                variant="outline"
                                                                size="sm"
                                                                disabled={actionInProgress === req.id}
                                                                onClick={() => handleReject(req.id)}
                                                                className="h-8 px-2 text-red-600 border-red-200 hover:bg-red-50"
                                                            >
                                                                {actionInProgress === req.id ? (
                                                                    <Loader2 className="h-4 w-4 animate-spin" />
                                                                ) : (
                                                                    <X className="h-4 w-4 mr-1" />
                                                                )}
                                                                Reject
                                                            </Button>
                                                            <Button
                                                                size="sm"
                                                                disabled={actionInProgress === req.id}
                                                                onClick={() => handleApprove(req.id)}
                                                                className="h-8 px-2 bg-green-600 hover:bg-green-700 text-white"
                                                            >
                                                                {actionInProgress === req.id ? (
                                                                    <Loader2 className="h-4 w-4 animate-spin" />
                                                                ) : (
                                                                    <Check className="h-4 w-4 mr-1" />
                                                                )}
                                                                Approve
                                                            </Button>
                                                        </div>
                                                    )}
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            )}
                        </CardContent>
                    </Card>
                )}

                <JoinOrgModal
                    open={isJoinModalOpen}
                    onOpenChange={setIsJoinModalOpen}
                />
            </div>
        </Layout>
    )
}
