"use client"

import React, { useCallback, useEffect, useState } from "react"
import { Layout } from "@/components/layout/layout"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Loader2 } from "lucide-react"
import {
    approveJoinRequest,
    fetchOrganizationMembers,
    JoinRequestResponse,
    listOrgJoinRequests,
    OrgMember,
    Organization,
    rejectJoinRequest,
    removeOrganizationMember,
    Role,
    updateOrganizationMemberRole,
} from "@/lib/api/org"
import { useOrgStore } from "@/stores/use-org-store"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useAuth } from "@/components/auth/auth-provider"

function formatDate(dateString: string | null | undefined): string {
    if (!dateString) return "-"
    return new Date(dateString).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    })
}

export default function MembersPage() {
    const { currentOrgId, organizations } = useOrgStore()
    const orgList = organizations ?? []
    const { user } = useAuth()

    const [members, setMembers] = useState<OrgMember[]>([])
    const [loadingMembers, setLoadingMembers] = useState<boolean>(false)
    const [memberActionUserId, setMemberActionUserId] = useState<string | null>(null)

    const [incomingRequests, setIncomingRequests] = useState<JoinRequestResponse[]>([])
    const [loadingIncoming, setLoadingIncoming] = useState<boolean>(false)
    const [requestActionId, setRequestActionId] = useState<string | null>(null)
    const [requestActionType, setRequestActionType] = useState<"approve" | "reject" | null>(null)
    const [rejectConfirmId, setRejectConfirmId] = useState<string | null>(null)

    const currentOrgRole = orgList.find((org: Organization) => org.id === currentOrgId)?.role
    const isOwner = currentOrgRole === "owner"

    const loadMembers = useCallback(async () => {
        if (!currentOrgId) {
            setMembers([])
            return
        }

        setLoadingMembers(true)
        try {
            const data = await fetchOrganizationMembers(currentOrgId)
            setMembers(data)
        } catch (error) {
            console.error("Failed to fetch organization members:", error)
            setMembers([])
        } finally {
            setLoadingMembers(false)
        }
    }, [currentOrgId])

    const loadIncomingRequests = useCallback(async () => {
        if (!currentOrgId || !isOwner) {
            setIncomingRequests([])
            setLoadingIncoming(false)
            return
        }

        setLoadingIncoming(true)
        try {
            const res = await listOrgJoinRequests(currentOrgId)
            setIncomingRequests(res.items)
        } catch (error) {
            console.error("Failed to fetch incoming join requests:", error)
            setIncomingRequests([])
        } finally {
            setLoadingIncoming(false)
        }
    }, [currentOrgId, isOwner])

    useEffect(() => {
        void loadMembers()
    }, [loadMembers])

    useEffect(() => {
        void loadIncomingRequests()
    }, [loadIncomingRequests])

    useEffect(() => {
        if (!rejectConfirmId) return
        if (incomingRequests.some((req) => req.id === rejectConfirmId)) return
        setRejectConfirmId(null)
    }, [incomingRequests, rejectConfirmId])

    const handleMemberRoleChange = async (targetUserId: string, nextRole: Role) => {
        if (!currentOrgId || memberActionUserId) return

        setMemberActionUserId(targetUserId)
        try {
            await updateOrganizationMemberRole(currentOrgId, targetUserId, nextRole)
            await loadMembers()
        } catch (error) {
            console.error("Failed to update member role:", error)
        } finally {
            setMemberActionUserId(null)
        }
    }

    const handleRemoveMember = async (targetUserId: string) => {
        if (!currentOrgId || memberActionUserId) return

        setMemberActionUserId(targetUserId)
        try {
            await removeOrganizationMember(currentOrgId, targetUserId)
            await loadMembers()
        } catch (error) {
            console.error("Failed to remove member:", error)
        } finally {
            setMemberActionUserId(null)
        }
    }

    const handleApproveRequest = async (requestId: string) => {
        if (requestActionId) return

        setRejectConfirmId(null)
        setRequestActionId(requestId)
        setRequestActionType("approve")
        try {
            await approveJoinRequest(requestId)
            await Promise.all([loadIncomingRequests(), loadMembers()])
        } catch (error) {
            console.error("Failed to approve request:", error)
        } finally {
            setRequestActionId(null)
            setRequestActionType(null)
        }
    }

    const handleRejectRequest = async (requestId: string) => {
        if (requestActionId) return
        if (rejectConfirmId !== requestId) {
            setRejectConfirmId(requestId)
            return
        }

        setRequestActionId(requestId)
        setRequestActionType("reject")
        try {
            await rejectJoinRequest(requestId, { reason: "Rejected by owner" })
            await loadIncomingRequests()
        } catch (error) {
            console.error("Failed to reject request:", error)
        } finally {
            setRequestActionId(null)
            setRequestActionType(null)
            setRejectConfirmId(null)
        }
    }

    const renderMemberRows = () => {
        if (loadingMembers) {
            return Array.from({ length: 3 }).map((_, index) => (
                <React.Fragment key={`members-skeleton-${index}`}>
                    <TableRow className="h-12 border-none">
                        <TableCell className={`px-4 ${index === 0 ? "border-t border-[var(--tempo-border)] first:rounded-tl-xl" : ""}`}>
                            <Skeleton className="h-4 w-[75%]" />
                        </TableCell>
                        <TableCell className={`px-4 ${index === 0 ? "border-t border-[var(--tempo-border)]" : ""}`}>
                            <Skeleton className="h-4 w-[85%]" />
                        </TableCell>
                        <TableCell className={`px-4 ${index === 0 ? "border-t border-[var(--tempo-border)]" : ""}`}>
                            <Skeleton className="h-4 w-[55%]" />
                        </TableCell>
                        <TableCell className={`px-4 ${index === 0 ? "border-t border-[var(--tempo-border)]" : ""}`}>
                            <Skeleton className="h-4 w-[65%]" />
                        </TableCell>
                        <TableCell className={`px-4 ${index === 0 ? "border-t border-[var(--tempo-border)] last:rounded-tr-xl" : ""}`}>
                            <Skeleton className="ml-auto h-4 w-12" />
                        </TableCell>
                    </TableRow>
                    {index < 2 ? (
                        <tr>
                            <td colSpan={5} className="p-0">
                                <div className="tempo-divider-dashed" />
                            </td>
                        </tr>
                    ) : null}
                </React.Fragment>
            ))
        }

        if (members.length === 0) {
            return (
                <TableRow className="h-12 border-none hover:bg-transparent">
                    <TableCell
                        colSpan={5}
                        className="px-4 py-10 text-center text-[12px] tempo-mono tempo-muted border-t border-[var(--tempo-border)] first:rounded-tl-xl last:rounded-tr-xl"
                    >
                        No members found.
                    </TableCell>
                </TableRow>
            )
        }

        return members.map((member, index) => {
            const isSelf = member.userId === user?.id
            const isFirstRow = index === 0
            const borderClass = isFirstRow ? "border-t border-[var(--tempo-border)]" : ""
            const canEditRole = isOwner && !isSelf
            const canRemove = isOwner && !isSelf
            const inProgress = memberActionUserId === member.userId

            return (
                <React.Fragment key={member.userId}>
                    <TableRow className="h-12 border-none hover:bg-muted/80">
                        <TableCell className={`px-4 text-[13px] text-foreground/85 ${borderClass} ${isFirstRow ? "first:rounded-tl-xl" : ""}`}>
                            {member.name ?? "Unknown User"}
                        </TableCell>
                        <TableCell className={`px-4 text-[13px] tempo-mono tempo-muted ${borderClass}`}>
                            {member.email ?? "-"}
                        </TableCell>
                        <TableCell className={`px-4 ${borderClass}`}>
                            {canEditRole ? (
                                <select
                                    value={member.role}
                                    disabled={inProgress}
                                    onChange={(e) => handleMemberRoleChange(member.userId, e.target.value as Role)}
                                    className="h-8 rounded-md border border-[var(--tempo-border)] bg-background px-2 text-[12px] tempo-mono cursor-pointer"
                                >
                                    <option value="owner">owner</option>
                                    <option value="executor">executor</option>
                                    <option value="member">member</option>
                                </select>
                            ) : (
                                <span className="inline-flex items-center text-[10px] font-medium uppercase tracking-wide tempo-status-neutral">
                                    {member.role}
                                </span>
                            )}
                        </TableCell>
                        <TableCell className={`px-4 text-[13px] tempo-mono tempo-muted ${borderClass}`}>
                            {formatDate(member.joinedAt ?? member.createdAt)}
                        </TableCell>
                        <TableCell className={`px-4 text-right ${borderClass} ${isFirstRow ? "last:rounded-tr-xl" : ""}`}>
                            {canRemove ? (
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => handleRemoveMember(member.userId)}
                                    disabled={inProgress}
                                    className="h-8 px-2 text-red-600 hover:text-red-700 cursor-pointer"
                                >
                                    {inProgress ? <Loader2 className="h-4 w-4 animate-spin" /> : "Remove"}
                                </Button>
                            ) : (
                                <span className="text-[12px] tempo-muted">-</span>
                            )}
                        </TableCell>
                    </TableRow>
                    {index < members.length - 1 ? (
                        <tr>
                            <td colSpan={5} className="p-0">
                                <div className="tempo-divider-dashed" />
                            </td>
                        </tr>
                    ) : null}
                </React.Fragment>
            )
        })
    }

    const renderIncomingRows = () => {
        if (!isOwner) {
            return (
                <TableRow className="h-12 border-none hover:bg-transparent">
                    <TableCell
                        colSpan={5}
                        className="px-4 py-10 text-center text-[12px] tempo-mono tempo-muted border-t border-[var(--tempo-border)] first:rounded-tl-xl last:rounded-tr-xl"
                    >
                        Only owners can review incoming join requests.
                    </TableCell>
                </TableRow>
            )
        }

        if (loadingIncoming) {
            return Array.from({ length: 3 }).map((_, index) => (
                <React.Fragment key={`incoming-skeleton-${index}`}>
                    <TableRow className="h-12 border-none">
                        <TableCell className={`px-4 ${index === 0 ? "border-t border-[var(--tempo-border)] first:rounded-tl-xl" : ""}`}>
                            <Skeleton className="h-4 w-[70%]" />
                        </TableCell>
                        <TableCell className={`px-4 ${index === 0 ? "border-t border-[var(--tempo-border)]" : ""}`}>
                            <Skeleton className="h-4 w-[80%]" />
                        </TableCell>
                        <TableCell className={`px-4 ${index === 0 ? "border-t border-[var(--tempo-border)]" : ""}`}>
                            <Skeleton className="h-4 w-[90%]" />
                        </TableCell>
                        <TableCell className={`px-4 ${index === 0 ? "border-t border-[var(--tempo-border)]" : ""}`}>
                            <Skeleton className="h-4 w-[65%]" />
                        </TableCell>
                        <TableCell className={`px-4 ${index === 0 ? "border-t border-[var(--tempo-border)] last:rounded-tr-xl" : ""}`}>
                            <Skeleton className="ml-auto h-4 w-16" />
                        </TableCell>
                    </TableRow>
                    {index < 2 ? (
                        <tr>
                            <td colSpan={5} className="p-0">
                                <div className="tempo-divider-dashed" />
                            </td>
                        </tr>
                    ) : null}
                </React.Fragment>
            ))
        }

        if (incomingRequests.length === 0) {
            return (
                <TableRow className="h-12 border-none hover:bg-transparent">
                    <TableCell
                        colSpan={5}
                        className="px-4 py-10 text-center text-[12px] tempo-mono tempo-muted border-t border-[var(--tempo-border)] first:rounded-tl-xl last:rounded-tr-xl"
                    >
                        No incoming requests found.
                    </TableCell>
                </TableRow>
            )
        }

        return incomingRequests.map((req, index) => {
            const isFirstRow = index === 0
            const borderClass = isFirstRow ? "border-t border-[var(--tempo-border)]" : ""
            const inProgress = requestActionId === req.id
            const isConfirmingReject = rejectConfirmId === req.id
            const requesterDisplayName = req.requesterName || req.requesterEmail || req.requesterUserId

            return (
                <React.Fragment key={req.id}>
                    <TableRow className="h-12 border-none hover:bg-muted/80">
                        <TableCell
                            className={`px-4 text-[13px] text-foreground/85 max-w-[180px] truncate ${borderClass} ${isFirstRow ? "first:rounded-tl-xl" : ""}`}
                            title={requesterDisplayName}
                        >
                            {requesterDisplayName}
                        </TableCell>
                        <TableCell
                            className={`px-4 text-[13px] tempo-mono tempo-muted max-w-[220px] truncate ${borderClass}`}
                            title={req.requesterEmail || ""}
                        >
                            {req.requesterEmail || "-"}
                        </TableCell>
                        <TableCell
                            className={`px-4 text-[13px] tempo-muted max-w-[240px] truncate ${borderClass}`}
                            title={req.message || ""}
                        >
                            {req.message || "—"}
                        </TableCell>
                        <TableCell className={`px-4 text-[13px] tempo-mono tempo-muted ${borderClass}`}>
                            {formatDate(req.createdAt)}
                        </TableCell>
                        <TableCell className={`px-4 text-right ${borderClass} ${isFirstRow ? "last:rounded-tr-xl" : ""}`}>
                            {req.status === "pending" ? (
                                <div className="inline-flex items-center gap-2">
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => handleApproveRequest(req.id)}
                                        disabled={inProgress}
                                        className="h-8 px-2 text-green-700 hover:text-green-800 disabled:text-muted-foreground cursor-pointer"
                                    >
                                        {inProgress && requestActionType === "approve" ? (
                                            <>
                                                <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                                                Approving...
                                            </>
                                        ) : (
                                            "Approve"
                                        )}
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => handleRejectRequest(req.id)}
                                        disabled={inProgress}
                                        className={`h-8 px-2 cursor-pointer ${
                                            isConfirmingReject
                                                ? "bg-red-50 text-red-700 hover:bg-red-100"
                                                : "text-red-600 hover:text-red-700"
                                        } disabled:text-muted-foreground`}
                                    >
                                        {inProgress && requestActionType === "reject" ? (
                                            <>
                                                <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                                                Rejecting...
                                            </>
                                        ) : isConfirmingReject ? (
                                            "Confirm Reject"
                                        ) : (
                                            "Reject"
                                        )}
                                    </Button>
                                    {isConfirmingReject && !inProgress ? (
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            className="h-8 px-2 tempo-muted hover:bg-muted/30 cursor-pointer"
                                            onClick={() => setRejectConfirmId(null)}
                                        >
                                            Cancel
                                        </Button>
                                    ) : null}
                                </div>
                            ) : (
                                <span className="text-[12px] tempo-muted">-</span>
                            )}
                        </TableCell>
                    </TableRow>
                    {index < incomingRequests.length - 1 ? (
                        <tr>
                            <td colSpan={5} className="p-0">
                                <div className="tempo-divider-dashed" />
                            </td>
                        </tr>
                    ) : null}
                </React.Fragment>
            )
        })
    }

    return (
        <Layout>
            <div>
                <div className="h-14 flex items-center justify-between px-4 bg-background">
                    <h1 className="tempo-text-card-title">Members</h1>
                </div>

                <div className="space-y-4">
                    <div>
                        <Table className="border-separate border-spacing-0 text-sm">
                            <TableHeader className="[&_tr]:border-none">
                                <TableRow className="hover:bg-transparent border-none">
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] first:rounded-tl-xl">Name</TableHead>
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Email</TableHead>
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Role</TableHead>
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Joined At</TableHead>
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] text-right tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] last:rounded-tr-xl">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody className="[&_tr]:border-none">{renderMemberRows()}</TableBody>
                        </Table>
                    </div>

                    <div>
                        <div className="h-10 px-4 bg-background flex items-center border-t border-[var(--tempo-border)] rounded-t-xl">
                            <h2 className="text-[13px] tracking-wider tempo-mono tempo-muted uppercase">Incoming Requests</h2>
                        </div>
                        <Table className="border-separate border-spacing-0 text-sm">
                            <TableHeader className="[&_tr]:border-none">
                                <TableRow className="hover:bg-transparent border-none">
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] first:rounded-tl-xl">Name</TableHead>
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Email</TableHead>
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Message</TableHead>
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Submitted At</TableHead>
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] text-right tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] last:rounded-tr-xl">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody className="[&_tr]:border-none">{renderIncomingRows()}</TableBody>
                        </Table>
                    </div>
                </div>
            </div>
        </Layout>
    )
}
