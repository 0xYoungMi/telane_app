"use client"

import React, { useCallback, useEffect, useState } from "react"
import { Layout } from "@/components/layout/layout"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Check, ChevronsUpDown, Loader2 } from "lucide-react"
import {
    approveJoinRequest,
    fetchOrganizationMembers,
    JoinRequestResponse,
    listOrgJoinRequests,
    OrgMember,
    Organization,
    rejectJoinRequest,
    removeOrganizationMember,
    transferOrganizationOwnership,
    Role,
    updateOrganizationMemberRole,
} from "@/lib/api/org"
import { useOrgStore } from "@/stores/use-org-store"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useAuth } from "@/components/auth/auth-provider"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { useToastStore } from "@/stores/toast-store"
import { TransferOwnershipModal } from "@/components/orgs/transfer-ownership-modal"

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

function TruncatedWithTooltip({
    value,
    fallback = "-",
}: {
    value: string | null | undefined
    fallback?: string
}) {
    const text = value && value.trim().length > 0 ? value : fallback

    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <span className="block w-full truncate">{text}</span>
            </TooltipTrigger>
            <TooltipContent side="bottom" align="start" className="tempo-popover">
                {text}
            </TooltipContent>
        </Tooltip>
    )
}

export default function MembersPage() {
    const { currentOrgId, organizations } = useOrgStore()
    const orgList = organizations ?? []
    const { user } = useAuth()
    const pushToast = useToastStore((state) => state.pushToast)

    const [members, setMembers] = useState<OrgMember[]>([])
    const [loadingMembers, setLoadingMembers] = useState<boolean>(false)
    const [editingUserId, setEditingUserId] = useState<string | null>(null)
    const [editingRole, setEditingRole] = useState<Role | null>(null)
    const [rolePopoverUserId, setRolePopoverUserId] = useState<string | null>(null)
    const [confirmRemoveUserId, setConfirmRemoveUserId] = useState<string | null>(null)
    const [memberSavingUserId, setMemberSavingUserId] = useState<string | null>(null)
    const [memberRemovingUserId, setMemberRemovingUserId] = useState<string | null>(null)
    const [transferTargetMember, setTransferTargetMember] = useState<OrgMember | null>(null)
    const [transferingOwnership, setTransferingOwnership] = useState<boolean>(false)

    const [incomingRequests, setIncomingRequests] = useState<JoinRequestResponse[]>([])
    const [loadingIncoming, setLoadingIncoming] = useState<boolean>(false)
    const [requestActionId, setRequestActionId] = useState<string | null>(null)
    const [requestActionType, setRequestActionType] = useState<"approve" | "reject" | null>(null)
    const [confirmRequestAction, setConfirmRequestAction] = useState<{ id: string; type: "approve" | "reject" } | null>(null)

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
        if (!confirmRequestAction) return
        if (incomingRequests.some((req) => req.id === confirmRequestAction.id)) return
        setConfirmRequestAction(null)
    }, [incomingRequests, confirmRequestAction])

    const handleMemberRoleSave = async (targetUserId: string) => {
        if (!currentOrgId || memberSavingUserId || !editingRole) return
        setMemberSavingUserId(targetUserId)
        try {
            await updateOrganizationMemberRole(currentOrgId, targetUserId, editingRole)
            setMembers((prev) =>
                prev.map((member) =>
                    member.userId === targetUserId
                        ? {
                              ...member,
                              role: editingRole,
                          }
                        : member,
                ),
            )
        } catch (error) {
            console.error("Failed to update member role:", error)
            pushToast({
                tone: "error",
                title: "Failed to save role",
                description: "Please try again.",
            })
        } finally {
            setMemberSavingUserId(null)
            setEditingUserId(null)
            setEditingRole(null)
            setRolePopoverUserId(null)
        }
    }

    const handleRemoveMember = async (targetUserId: string) => {
        if (!currentOrgId || memberRemovingUserId) return

        setMemberRemovingUserId(targetUserId)
        try {
            await removeOrganizationMember(currentOrgId, targetUserId)
            setMembers((prev) => prev.filter((member) => member.userId !== targetUserId))
        } catch (error) {
            console.error("Failed to remove member:", error)
            pushToast({
                tone: "error",
                title: "Failed to remove member",
                description: "Please try again.",
            })
        } finally {
            setMemberRemovingUserId(null)
            setConfirmRemoveUserId(null)
        }
    }

    const handleTransferOwnership = async () => {
        if (!currentOrgId || !transferTargetMember || transferingOwnership) return

        setTransferingOwnership(true)
        try {
            await transferOrganizationOwnership(currentOrgId, transferTargetMember.userId)
            await loadMembers()
            setTransferTargetMember(null)
            pushToast({
                tone: "success",
                title: "Ownership transferred",
                description: "Organization owner has been updated.",
            })
        } catch (error) {
            console.error("Failed to transfer ownership:", error)
            pushToast({
                tone: "error",
                title: "Failed to transfer ownership",
                description: "This action is not available yet.",
            })
        } finally {
            setTransferingOwnership(false)
        }
    }

    const handleApproveRequest = async (requestId: string) => {
        if (requestActionId) return

        setRequestActionId(requestId)
        setRequestActionType("approve")
        try {
            await approveJoinRequest(requestId)
            await Promise.all([loadIncomingRequests(), loadMembers()])
        } catch (error) {
            console.error("Failed to approve request:", error)
            pushToast({
                tone: "error",
                title: "Failed to approve request",
                description: error instanceof Error ? error.message : "Please try again.",
            })
        } finally {
            setRequestActionId(null)
            setRequestActionType(null)
        }
    }

    const handleRejectRequest = async (requestId: string) => {
        if (requestActionId) return

        setRequestActionId(requestId)
        setRequestActionType("reject")
        try {
            await rejectJoinRequest(requestId, { reason: "Rejected by owner" })
            await loadIncomingRequests()
        } catch (error) {
            console.error("Failed to reject request:", error)
            pushToast({
                tone: "error",
                title: "Failed to reject request",
                description: error instanceof Error ? error.message : "Please try again.",
            })
        } finally {
            setRequestActionId(null)
            setRequestActionType(null)
        }
    }

    const renderMemberRows = () => {
        if (loadingMembers) {
            return Array.from({ length: 3 }).map((_, index) => (
                <React.Fragment key={`members-skeleton-${index}`}>
                    <TableRow className="h-12 border-none">
                        <TableCell className={`w-[180px] px-4 ${index === 0 ? "border-t border-[var(--tempo-border)] first:rounded-tl-xl" : ""}`}>
                            <Skeleton className="h-4 w-[170px]" />
                        </TableCell>
                        <TableCell className={`w-[240px] px-4 ${index === 0 ? "border-t border-[var(--tempo-border)]" : ""}`}>
                            <Skeleton className="h-4 w-[230px]" />
                        </TableCell>
                        <TableCell className={`w-[240px] px-4 ${index === 0 ? "border-t border-[var(--tempo-border)]" : ""}`}>
                            <Skeleton className="h-4 w-[220px]" />
                        </TableCell>
                        <TableCell className={`w-[140px] px-4 ${index === 0 ? "border-t border-[var(--tempo-border)]" : ""}`}>
                            <Skeleton className="h-4 w-[130px]" />
                        </TableCell>
                        <TableCell className={`w-[280px] px-4 ${index === 0 ? "border-t border-[var(--tempo-border)] last:rounded-tr-xl" : ""}`}>
                            <Skeleton className="ml-auto h-4 w-[250px]" />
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
            const isEditing = editingUserId === member.userId
            const isSaving = memberSavingUserId === member.userId
            const isRemoving = memberRemovingUserId === member.userId

            return (
                <React.Fragment key={member.userId}>
                    <TableRow className="h-12 border-none hover:bg-muted/80">
                        <TableCell
                            className={`w-[180px] px-4 text-[13px] text-foreground/85 truncate ${borderClass} ${isFirstRow ? "first:rounded-tl-xl" : ""}`}
                        >
                            <TruncatedWithTooltip value={member.name ?? "Unknown User"} />
                        </TableCell>
                        <TableCell
                            className={`w-[240px] px-4 text-[13px] tempo-mono tempo-muted truncate ${borderClass}`}
                        >
                            <TruncatedWithTooltip value={member.email} />
                        </TableCell>
                        <TableCell className={`w-[240px] px-4 ${borderClass}`}>
                            {canEditRole && isEditing ? (
                                <Popover
                                    open={rolePopoverUserId === member.userId}
                                    onOpenChange={(open) => setRolePopoverUserId(open ? member.userId : null)}
                                >
                                    <PopoverTrigger asChild>
                                        <button
                                            type="button"
                                            disabled={isSaving}
                                            className="inline-flex h-8 w-[104px] items-center justify-between rounded-sm px-2 text-[10px] uppercase tracking-wide font-medium tempo-muted tempo-border hover:bg-muted/30 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                        >
                                            {editingRole ?? member.role}
                                            <ChevronsUpDown className="h-3 w-3 opacity-50" />
                                        </button>
                                    </PopoverTrigger>
                                    <PopoverContent align="start" className="w-40 p-1 tempo-popover rounded-lg shadow-none">
                                        {(["executor", "member"] as Role[]).map((role) => (
                                            <button
                                                key={role}
                                                type="button"
                                                className="w-full h-8 px-2 flex items-center justify-between rounded-sm text-[12px] tempo-mono uppercase tracking-wide hover:bg-muted/30 cursor-pointer"
                                                onClick={() => {
                                                    setEditingRole(role)
                                                    setRolePopoverUserId(null)
                                                }}
                                            >
                                                <span>{role}</span>
                                                {(editingRole ?? member.role) === role ? <Check className="h-3.5 w-3.5 opacity-70" /> : null}
                                            </button>
                                        ))}
                                    </PopoverContent>
                                </Popover>
                            ) : (
                                <span className="inline-flex h-8 w-[104px] items-center text-[10px] font-medium uppercase tracking-wide tempo-status-neutral">
                                    {member.role}
                                </span>
                            )}
                        </TableCell>
                        <TableCell className={`w-[140px] px-4 text-[13px] tempo-mono tempo-muted ${borderClass}`}>
                            {formatDate(member.joinedAt ?? member.createdAt)}
                        </TableCell>
                        <TableCell className={`w-[280px] px-4 text-right ${borderClass} ${isFirstRow ? "last:rounded-tr-xl" : ""}`}>
                            {canRemove ? (
                                <div className="inline-flex items-center gap-1">
                                    {isEditing ? (
                                        <>
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                disabled={isSaving}
                                                onClick={() => void handleMemberRoleSave(member.userId)}
                                                className="h-8 px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 hover:text-green-700 cursor-pointer"
                                            >
                                                {isSaving ? (
                                                    <>
                                                        <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                                                        Saving...
                                                    </>
                                                ) : (
                                                    "Save"
                                                )}
                                            </Button>
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                disabled={isSaving}
                                                onClick={() => {
                                                    setEditingUserId(null)
                                                    setEditingRole(null)
                                                    setConfirmRemoveUserId(null)
                                                    setRolePopoverUserId(null)
                                                }}
                                                className="h-8 px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 cursor-pointer"
                                            >
                                                Cancel
                                            </Button>
                                        </>
                                    ) : (
                                        <>
                                            {confirmRemoveUserId === member.userId ? (
                                                <>
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        disabled={isRemoving}
                                                        onClick={() => void handleRemoveMember(member.userId)}
                                                        className="h-8 px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 hover:text-red-600 cursor-pointer"
                                                    >
                                                        {isRemoving ? (
                                                            <>
                                                                <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                                                                Removing...
                                                            </>
                                                        ) : (
                                                            "Confirm"
                                                        )}
                                                    </Button>
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        disabled={isRemoving}
                                                        className="h-8 px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 cursor-pointer"
                                                        onClick={() => setConfirmRemoveUserId(null)}
                                                    >
                                                        Cancel
                                                    </Button>
                                                </>
                                            ) : (
                                                <>
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        disabled={isRemoving}
                                                        onClick={() => {
                                                            setEditingUserId(member.userId)
                                                            setEditingRole(member.role)
                                                            setConfirmRemoveUserId(null)
                                                            setRolePopoverUserId(null)
                                                        }}
                                                        className="h-8 px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 cursor-pointer"
                                                    >
                                                        Edit
                                                    </Button>
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        disabled={isRemoving}
                                                        onClick={() => setConfirmRemoveUserId(member.userId)}
                                                        className="h-8 px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 hover:text-red-600 cursor-pointer"
                                                    >
                                                        Remove
                                                    </Button>
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        disabled={isRemoving}
                                                        onClick={() => setTransferTargetMember(member)}
                                                        className="h-7 px-2 text-[11px] tempo-mono tempo-muted tempo-border rounded-sm hover:bg-muted/30 cursor-pointer"
                                                    >
                                                        Transfer Owner
                                                    </Button>
                                                </>
                                            )}
                                        </>
                                    )}
                                </div>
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
                        <TableCell className={`w-[180px] px-4 ${index === 0 ? "border-t border-[var(--tempo-border)] first:rounded-tl-xl" : ""}`}>
                            <Skeleton className="h-4 w-[180px]" />
                        </TableCell>
                        <TableCell className={`w-[240px] px-4 ${index === 0 ? "border-t border-[var(--tempo-border)]" : ""}`}>
                            <Skeleton className="h-4 w-[240px]" />
                        </TableCell>
                        <TableCell className={`w-[240px] px-4 ${index === 0 ? "border-t border-[var(--tempo-border)]" : ""}`}>
                            <Skeleton className="h-4 w-[220px]" />
                        </TableCell>
                        <TableCell className={`w-[140px] px-4 ${index === 0 ? "border-t border-[var(--tempo-border)]" : ""}`}>
                            <Skeleton className="h-4 w-[130px]" />
                        </TableCell>
                        <TableCell className={`w-[280px] px-4 ${index === 0 ? "border-t border-[var(--tempo-border)] last:rounded-tr-xl" : ""}`}>
                            <Skeleton className="ml-auto h-4 w-[250px]" />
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
            const isConfirming = confirmRequestAction?.id === req.id
            const requesterDisplayName = req.requesterName || req.requesterEmail || req.requesterUserId

            return (
                <React.Fragment key={req.id}>
                    <TableRow className="h-12 border-none hover:bg-muted/80">
                        <TableCell
                            className={`w-[180px] px-4 text-[13px] text-foreground/85 truncate ${borderClass} ${isFirstRow ? "first:rounded-tl-xl" : ""}`}
                        >
                            <TruncatedWithTooltip value={requesterDisplayName} />
                        </TableCell>
                        <TableCell
                            className={`w-[240px] px-4 text-[13px] tempo-mono tempo-muted truncate ${borderClass}`}
                        >
                            <TruncatedWithTooltip value={req.requesterEmail} />
                        </TableCell>
                        <TableCell
                            className={`w-[240px] px-4 text-[13px] tempo-muted truncate ${borderClass}`}
                        >
                            <TruncatedWithTooltip value={req.message} fallback="—" />
                        </TableCell>
                        <TableCell className={`w-[140px] px-4 text-[13px] tempo-mono tempo-muted ${borderClass}`}>
                            {formatDate(req.createdAt)}
                        </TableCell>
                        <TableCell className={`w-[280px] px-4 text-right ${borderClass} ${isFirstRow ? "last:rounded-tr-xl" : ""}`}>
                            {req.status === "pending" ? (
                                <div className="inline-flex items-center gap-2">
                                    {isConfirming ? (
                                        <>
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => {
                                                    if (confirmRequestAction?.type === "approve") {
                                                        void handleApproveRequest(req.id)
                                                        return
                                                    }
                                                    void handleRejectRequest(req.id)
                                                }}
                                                disabled={inProgress}
                                                className={`h-8 px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 ${
                                                    confirmRequestAction?.type === "approve"
                                                        ? "hover:text-green-700"
                                                        : "hover:text-red-600"
                                                } disabled:text-muted-foreground cursor-pointer`}
                                            >
                                                {inProgress ? (
                                                    <>
                                                        <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                                                        {requestActionType === "approve" ? "Approving..." : "Rejecting..."}
                                                    </>
                                                ) : (
                                                    "Confirm"
                                                )}
                                            </Button>
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => setConfirmRequestAction(null)}
                                                disabled={inProgress}
                                                className="h-8 px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 cursor-pointer"
                                            >
                                                Cancel
                                            </Button>
                                        </>
                                    ) : (
                                        <>
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => setConfirmRequestAction({ id: req.id, type: "approve" })}
                                                disabled={inProgress}
                                                className="h-8 px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 hover:text-green-700 disabled:text-muted-foreground cursor-pointer"
                                            >
                                                Approve
                                            </Button>
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => setConfirmRequestAction({ id: req.id, type: "reject" })}
                                                disabled={inProgress}
                                                className="h-8 px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 hover:text-red-600 disabled:text-muted-foreground cursor-pointer"
                                            >
                                                Reject
                                            </Button>
                                        </>
                                    )}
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
        <>
            <Layout>
                <TooltipProvider delayDuration={100} skipDelayDuration={0}>
                    <div>
                        <div className="h-14 flex items-center justify-between px-4 bg-background">
                            <h1 className="tempo-text-card-title">Members</h1>
                        </div>

                        <div className="space-y-4">
                            <div>
                        <Table className="table-fixed border-separate border-spacing-0 text-sm">
                                    <TableHeader className="[&_tr]:border-none">
                                        <TableRow className="hover:bg-transparent border-none">
                                            <TableHead className="px-4 h-10 w-[180px] tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] first:rounded-tl-xl">Name</TableHead>
                                            <TableHead className="px-4 h-10 w-[240px] tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Email</TableHead>
                                            <TableHead className="px-4 h-10 w-[240px] tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Role</TableHead>
                                            <TableHead className="px-4 h-10 w-[140px] tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Joined At</TableHead>
                                            <TableHead className="px-4 h-10 w-[280px] tracking-wider text-[13px] text-right tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] last:rounded-tr-xl">Actions</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody className="[&_tr]:border-none">{renderMemberRows()}</TableBody>
                                </Table>
                            </div>

                            <div>
                                <div className="h-10 px-4 bg-background flex items-center border-t border-[var(--tempo-border)] rounded-t-xl">
                                    <h2 className="text-[13px] tracking-wider tempo-mono tempo-muted uppercase">Incoming Requests</h2>
                                </div>
                        <Table className="table-fixed border-separate border-spacing-0 text-sm">
                                    <TableHeader className="[&_tr]:border-none">
                                        <TableRow className="hover:bg-transparent border-none">
                                    <TableHead className="px-4 h-10 w-[180px] tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] first:rounded-tl-xl">Name</TableHead>
                                    <TableHead className="px-4 h-10 w-[240px] tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Email</TableHead>
                                    <TableHead className="px-4 h-10 w-[240px] tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Message</TableHead>
                                    <TableHead className="px-4 h-10 w-[140px] tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">Submitted At</TableHead>
                                            <TableHead className="px-4 h-10 w-[280px] tracking-wider text-[13px] text-right tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] last:rounded-tr-xl">Actions</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody className="[&_tr]:border-none">{renderIncomingRows()}</TableBody>
                                </Table>
                            </div>
                        </div>
                    </div>
                </TooltipProvider>
            </Layout>
            <TransferOwnershipModal
                open={Boolean(transferTargetMember)}
                targetMember={transferTargetMember}
                isSubmitting={transferingOwnership}
                onOpenChange={(open) => {
                    if (!open) setTransferTargetMember(null)
                }}
                onConfirm={() => void handleTransferOwnership()}
            />
        </>
    )
}
