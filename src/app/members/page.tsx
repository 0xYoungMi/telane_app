"use client"

import React, { useState, useEffect, useCallback } from "react"
import { Layout } from "@/components/layout/layout"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Loader2 } from "lucide-react"
import {
    listOrgJoinRequests,
    approveJoinRequest,
    rejectJoinRequest,
    JoinRequestResponse,
    fetchOrganizationMembers,
    updateOrganizationMemberRole,
    removeOrganizationMember,
    OrgMember,
    Role,
} from "@/lib/api/org"
import { useOrgStore } from "@/stores/use-org-store"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useAuth } from "@/components/auth/auth-provider"

export default function MembersPage() {
    const { currentOrgId, organizations } = useOrgStore()
    const { user } = useAuth()

    const [members, setMembers] = useState<OrgMember[]>([])
    const [loadingMembers, setLoadingMembers] = useState(false)
    const [membersActionInProgress, setMembersActionInProgress] = useState<string | null>(null)

    const [orgRequests, setOrgRequests] = useState<JoinRequestResponse[]>([])
    const [loadingOrgRequests, setLoadingOrgRequests] = useState(false)
    const [canSeeIncomingRequests, setCanSeeIncomingRequests] = useState(false)
    const [actionInProgress, setActionInProgress] = useState<string | null>(null)

    const currentOrgRole = organizations.find((org) => org.id === currentOrgId)?.role
    const isOwner = currentOrgRole === "owner"

    const fetchMembers = useCallback(async () => {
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

    const fetchOrgRequests = useCallback(async () => {
        if (!currentOrgId) {
            setCanSeeIncomingRequests(false)
            return
        }

        setLoadingOrgRequests(true)
        try {
            const res = await listOrgJoinRequests(currentOrgId)
            setOrgRequests(res.items)
            setCanSeeIncomingRequests(true)
        } catch (error) {
            console.error("Failed to fetch org join requests (likely not owner):", error)
            setCanSeeIncomingRequests(false)
        } finally {
            setLoadingOrgRequests(false)
        }
    }, [currentOrgId])

    useEffect(() => {
        fetchMembers()
    }, [fetchMembers])

    useEffect(() => {
        fetchOrgRequests()
    }, [fetchOrgRequests])

    const handleMemberRoleChange = async (targetUserId: string, nextRole: Role) => {
        if (!currentOrgId || membersActionInProgress) return
        setMembersActionInProgress(targetUserId)
        try {
            await updateOrganizationMemberRole(currentOrgId, targetUserId, nextRole)
            await fetchMembers()
        } catch (error) {
            console.error("Failed to update member role:", error)
        } finally {
            setMembersActionInProgress(null)
        }
    }

    const handleRemoveMember = async (targetUserId: string) => {
        if (!currentOrgId || membersActionInProgress) return
        setMembersActionInProgress(targetUserId)
        try {
            await removeOrganizationMember(currentOrgId, targetUserId)
            await fetchMembers()
        } catch (error) {
            console.error("Failed to remove member:", error)
        } finally {
            setMembersActionInProgress(null)
        }
    }

    const handleApprove = async (id: string) => {
        if (actionInProgress) return
        setActionInProgress(id)
        try {
            await approveJoinRequest(id)
            await Promise.all([fetchOrgRequests(), fetchMembers()])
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
            await rejectJoinRequest(id, { reason: "Rejected by owner" })
            await fetchOrgRequests()
        } catch (error) {
            console.error("Failed to reject request:", error)
        } finally {
            setActionInProgress(null)
        }
    }

    const formatDate = (dateString: string | null | undefined) => {
        if (!dateString) return "-"
        return new Date(dateString).toLocaleDateString(undefined, {
            year: "numeric",
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        })
    }

    const getStatusClassName = (status: JoinRequestResponse["status"]) => {
        switch (status) {
            case "pending":
                return "tempo-status-warning"
            case "approved":
                return "tempo-status-success"
            case "rejected":
                return "tempo-status-error"
            case "cancelled":
            default:
                return "tempo-status-neutral"
        }
    }

    return (
        <Layout>
            <div>
                <div className="h-14 flex items-center justify-between px-4 bg-background">
                    <h1 className="tempo-text-card-title">Members</h1>
                </div>

                <div className="space-y-4">
                    <div>
                        <div className="h-10 px-4 bg-background flex items-center border-t border-[var(--tempo-border)] rounded-t-xl">
                            <h2 className="text-[13px] tracking-wider tempo-mono tempo-muted uppercase">Members</h2>
                        </div>
                        <Table className="border-separate border-spacing-0 text-sm">
                            <TableHeader className="[&_tr]:border-none">
                                <TableRow className="hover:bg-transparent border-none">
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] first:rounded-tl-xl">Name</TableHead>
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Email</TableHead>
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Role</TableHead>
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Joined At</TableHead>
                                    <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] text-right last:rounded-tr-xl">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody className="[&_tr]:border-none">
                                {loadingMembers ? (
                                    Array.from({ length: 3 }).map((_, index) => (
                                        <React.Fragment key={`members-skeleton-${index}`}>
                                            <TableRow className="h-12 border-none">
                                                <TableCell className={`px-4 ${index === 0 ? "border-t border-[var(--tempo-border)] first:rounded-tl-xl" : ""}`}>
                                                    <Skeleton className="h-4 w-[70%]" />
                                                </TableCell>
                                                <TableCell className={`px-4 ${index === 0 ? "border-t border-[var(--tempo-border)]" : ""}`}>
                                                    <Skeleton className="h-4 w-[80%]" />
                                                </TableCell>
                                                <TableCell className={`px-4 ${index === 0 ? "border-t border-[var(--tempo-border)]" : ""}`}>
                                                    <Skeleton className="h-4 w-[50%]" />
                                                </TableCell>
                                                <TableCell className={`px-4 ${index === 0 ? "border-t border-[var(--tempo-border)]" : ""}`}>
                                                    <Skeleton className="h-4 w-[65%]" />
                                                </TableCell>
                                                <TableCell className={`px-4 ${index === 0 ? "border-t border-[var(--tempo-border)] last:rounded-tr-xl" : ""}`}>
                                                    <Skeleton className="ml-auto h-4 w-10" />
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
                                ) : (
                                    <>
                                        {members.length === 0 ? (
                                            <TableRow className="hover:bg-transparent border-none h-12">
                                                <TableCell colSpan={5} className="px-4 text-center text-[12px] tempo-mono tempo-muted border-t border-[var(--tempo-border)] first:rounded-tl-xl last:rounded-tr-xl">
                                                    No members found.
                                                </TableCell>
                                            </TableRow>
                                        ) : (
                                            members.map((member, index) => {
                                                const isSelf = member.userId === user?.id
                                                const isFirstRow = index === 0
                                                const borderClass = isFirstRow ? "border-t border-[var(--tempo-border)] first:rounded-tl-xl last:rounded-tr-xl" : ""
                                                const roleEditable = isOwner && !isSelf
                                                const canRemove = isOwner && !isSelf

                                                return (
                                                    <React.Fragment key={member.userId}>
                                                        <TableRow className="h-12 hover:bg-muted/80 border-none">
                                                            <TableCell className={`px-4 text-[13px] text-foreground/85 ${borderClass}`}>
                                                                {member.name ?? 'Unknown User'}
                                                            </TableCell>
                                                            <TableCell className={`px-4 text-[13px] tempo-mono tempo-muted ${borderClass}`}>
                                                                {member.email ?? '-'}
                                                            </TableCell>
                                                            <TableCell className={`px-4 ${borderClass}`}>
                                                                {roleEditable ? (
                                                                    <select
                                                                        value={member.role}
                                                                        disabled={membersActionInProgress === member.userId}
                                                                        onChange={(e) => handleMemberRoleChange(member.userId, e.target.value as Role)}
                                                                        className="h-8 rounded-md border border-[var(--tempo-border)] bg-background px-2 text-[12px] tempo-mono cursor-pointer"
                                                                    >
                                                                        <option value="owner">owner</option>
                                                                        <option value="executor">executor</option>
                                                                        <option value="member">member</option>
                                                                    </select>
                                                                ) : (
                                                                    <span className="inline-flex items-center text-[10px] font-medium uppercase tracking-wide tempo-status-neutral">{member.role}</span>
                                                                )}
                                                            </TableCell>
                                                            <TableCell className={`px-4 text-[13px] tempo-mono tempo-muted ${borderClass}`}>
                                                                {formatDate(member.joinedAt ?? member.createdAt)}
                                                            </TableCell>
                                                            <TableCell className={`px-4 text-right ${borderClass}`}>
                                                                {canRemove ? (
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="sm"
                                                                        onClick={() => handleRemoveMember(member.userId)}
                                                                        disabled={membersActionInProgress === member.userId}
                                                                        className="h-8 px-2 text-red-600 hover:text-red-700 cursor-pointer"
                                                                    >
                                                                        {membersActionInProgress === member.userId ? <Loader2 className="h-4 w-4 animate-spin" /> : "Remove"}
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
                                        )}

                                        {Array.from({ length: members.length === 0 ? 2 : Math.max(0, 3 - members.length) }).map((_, idx) => (
                                            <React.Fragment key={`members-min-row-${idx}`}>
                                                <tr>
                                                    <td colSpan={5} className="p-0">
                                                        <div className="tempo-divider-dashed" />
                                                    </td>
                                                </tr>
                                                <TableRow className="h-12 hover:bg-transparent border-none">
                                                    <TableCell className="px-4">&nbsp;</TableCell>
                                                    <TableCell className="px-4">&nbsp;</TableCell>
                                                    <TableCell className="px-4">&nbsp;</TableCell>
                                                    <TableCell className="px-4">&nbsp;</TableCell>
                                                    <TableCell className="px-4">&nbsp;</TableCell>
                                                </TableRow>
                                            </React.Fragment>
                                        ))}
                                    </>
                                )}
                            </TableBody>
                        </Table>
                    </div>

                    <div>
                        <div className="h-10 px-4 bg-background flex items-center border-t border-[var(--tempo-border)] rounded-t-xl">
                            <h2 className="text-[13px] tracking-wider tempo-mono tempo-muted uppercase">Incoming Requests</h2>
                        </div>
                        {canSeeIncomingRequests ? (
                            <Table className="border-separate border-spacing-0 text-sm">
                                <TableHeader className="[&_tr]:border-none">
                                    <TableRow className="hover:bg-transparent border-none">
                                        <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] first:rounded-tl-xl">Requester ID</TableHead>
                                        <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Message</TableHead>
                                        <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Status</TableHead>
                                        <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Submitted At</TableHead>
                                        <TableHead className="px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] text-right last:rounded-tr-xl">Actions</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody className="[&_tr]:border-none">
                                    {loadingOrgRequests ? (
                                        <TableRow className="hover:bg-transparent border-none">
                                            <TableCell colSpan={5} className="py-12 text-center text-[12px] tempo-mono tempo-muted border-t border-[var(--tempo-border)]">
                                                <div className="inline-flex items-center gap-2">
                                                    <Loader2 className="h-4 w-4 animate-spin" />
                                                    Loading incoming requests...
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    ) : orgRequests.length === 0 ? (
                                        <TableRow className="hover:bg-transparent border-none">
                                            <TableCell colSpan={5} className="py-12 text-center text-[12px] tempo-mono tempo-muted border-t border-[var(--tempo-border)]">
                                                No incoming requests found for this organization.
                                            </TableCell>
                                        </TableRow>
                                    ) : (
                                        orgRequests.map((req, index) => {
                                            const isFirstRow = index === 0
                                            const borderClass = isFirstRow ? "border-t border-[var(--tempo-border)]" : ""
                                            return (
                                                <React.Fragment key={req.id}>
                                                    <TableRow className="h-12 hover:bg-muted/80 border-none">
                                                        <TableCell className={`px-4 text-[13px] tempo-mono text-foreground/85 max-w-[180px] truncate ${borderClass}`} title={req.requesterUserId}>
                                                            {req.requesterUserId}
                                                        </TableCell>
                                                        <TableCell className={`px-4 text-[13px] tempo-muted max-w-[240px] truncate ${borderClass}`} title={req.message || ""}>
                                                            {req.message || "—"}
                                                        </TableCell>
                                                        <TableCell className={`px-4 ${borderClass}`}>
                                                            <span className={`inline-flex items-center text-[10px] font-medium uppercase tracking-wide ${getStatusClassName(req.status)}`}>
                                                                {req.status}
                                                            </span>
                                                        </TableCell>
                                                        <TableCell className={`px-4 text-[13px] tempo-mono tempo-muted ${borderClass}`}>
                                                            {formatDate(req.createdAt)}
                                                        </TableCell>
                                                        <TableCell className={`px-4 text-right ${borderClass}`}>
                                                            {req.status === "pending" ? (
                                                                <div className="inline-flex gap-2">
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="sm"
                                                                        onClick={() => handleApprove(req.id)}
                                                                        disabled={actionInProgress === req.id}
                                                                        className="h-8 px-2 text-green-700 hover:text-green-800 cursor-pointer"
                                                                    >
                                                                        {actionInProgress === req.id ? <Loader2 className="h-4 w-4 animate-spin" /> : "Approve"}
                                                                    </Button>
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="sm"
                                                                        onClick={() => handleReject(req.id)}
                                                                        disabled={actionInProgress === req.id}
                                                                        className="h-8 px-2 text-red-600 hover:text-red-700 cursor-pointer"
                                                                    >
                                                                        Reject
                                                                    </Button>
                                                                </div>
                                                            ) : (
                                                                <span className="text-[12px] tempo-muted">-</span>
                                                            )}
                                                        </TableCell>
                                                    </TableRow>
                                                    {index < orgRequests.length - 1 ? (
                                                        <tr>
                                                            <td colSpan={5} className="p-0">
                                                                <div className="tempo-divider-dashed" />
                                                            </td>
                                                        </tr>
                                                    ) : null}
                                                </React.Fragment>
                                            )
                                        })
                                    )}
                                </TableBody>
                            </Table>
                        ) : (
                            <div className="px-4 py-10 border-t border-[var(--tempo-border)] rounded-t-xl">
                                <p className="text-[13px] tempo-muted">Only owners can review incoming join requests.</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </Layout>
    )
}
