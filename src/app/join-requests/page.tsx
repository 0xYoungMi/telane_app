"use client"

import React, { useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Header } from "@/components/layout/header"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Loader2 } from "lucide-react"
import { cancelJoinRequest, JoinRequestResponse, listMyJoinRequests } from "@/lib/api/org"
import { useOrgStore } from "@/stores/use-org-store"
import { JoinOrgModal } from "@/components/orgs/join-org-modal"
import { useToastStore } from "@/stores/toast-store"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"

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

export default function JoinRequestsPage() {
    const router = useRouter()
    const { organizations, organizationsLoaded } = useOrgStore()
    const pushToast = useToastStore((state) => state.pushToast)
    const initializedRef = useRef<boolean>(false)
    const [requests, setRequests] = useState<JoinRequestResponse[]>([])
    const [loading, setLoading] = useState<boolean>(false)
    const [actionInProgressId, setActionInProgressId] = useState<string | null>(null)
    const [confirmCancelRequestId, setConfirmCancelRequestId] = useState<string | null>(null)
    const [joinOrgOpen, setJoinOrgOpen] = useState(false)
    const [canNavigateBack, setCanNavigateBack] = useState(false)

    const loadMyRequests = useCallback(async () => {
        setLoading(true)
        try {
            const res = await listMyJoinRequests()
            setRequests(res.items)
        } catch (error) {
            console.error("Failed to fetch my join requests:", error)
            setRequests([])
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        if (!organizationsLoaded || initializedRef.current) return
        initializedRef.current = true
        void loadMyRequests()
    }, [organizationsLoaded, loadMyRequests])

    useEffect(() => {
        const referrer = document.referrer
        const hasSameOriginReferrer =
            !!referrer &&
            referrer.startsWith(window.location.origin)

        if (!hasSameOriginReferrer) {
            setCanNavigateBack(false)
            return
        }

        try {
            const refPath = new URL(referrer).pathname
            setCanNavigateBack(refPath !== '/')
        } catch {
            setCanNavigateBack(false)
        }
    }, [])

    const handleCancel = async (requestId: string) => {
        if (actionInProgressId) return

        setActionInProgressId(requestId)
        try {
            await cancelJoinRequest(requestId)
            await loadMyRequests()
        } catch (error) {
            console.error("Failed to cancel join request:", error)
            pushToast({
                tone: "error",
                title: "Failed to cancel request",
                description: error instanceof Error ? error.message : "Please try again.",
            })
        } finally {
            setActionInProgressId(null)
            setConfirmCancelRequestId(null)
        }
    }

    const renderRows = () => {
        if (loading) {
            return Array.from({ length: 3 }).map((_, index) => (
                <React.Fragment key={`join-requests-skeleton-${index}`}>
                    <TableRow className="h-12 border-none">
                        <TableCell className={`w-[180px] px-4 ${index === 0 ? "border-t border-[var(--tempo-border)] first:rounded-tl-xl" : ""}`}>
                            <Skeleton className="h-4 w-[140px]" />
                        </TableCell>
                        <TableCell className={`w-[220px] px-4 ${index === 0 ? "border-t border-[var(--tempo-border)]" : ""}`}>
                            <Skeleton className="h-4 w-[180px]" />
                        </TableCell>
                        <TableCell className={`w-[140px] px-4 ${index === 0 ? "border-t border-[var(--tempo-border)]" : ""}`}>
                            <Skeleton className="h-4 w-[100px]" />
                        </TableCell>
                        <TableCell className={`w-[180px] px-4 ${index === 0 ? "border-t border-[var(--tempo-border)]" : ""}`}>
                            <Skeleton className="h-4 w-[140px]" />
                        </TableCell>
                        <TableCell className={`w-[250px] px-4 ${index === 0 ? "border-t border-[var(--tempo-border)]" : ""}`}>
                            <Skeleton className="h-4 w-[200px]" />
                        </TableCell>
                        <TableCell className={`w-[150px] px-4 ${index === 0 ? "border-t border-[var(--tempo-border)]" : ""}`}>
                            <Skeleton className="h-4 w-[110px]" />
                        </TableCell>
                        <TableCell className={`w-[200px] px-4 ${index === 0 ? "border-t border-[var(--tempo-border)] last:rounded-tr-xl" : ""}`}>
                            <Skeleton className="ml-auto h-4 w-[150px]" />
                        </TableCell>
                    </TableRow>
                    {index < 2 ? (
                        <tr>
                            <td colSpan={7} className="p-0">
                                <div className="tempo-divider-dashed" />
                            </td>
                        </tr>
                    ) : null}
                </React.Fragment>
            ))
        }

        if (requests.length === 0) {
            return (
                <TableRow className="h-12 border-none hover:bg-transparent">
                    <TableCell
                        colSpan={7}
                        className="px-4 py-10 text-center text-[12px] tempo-mono tempo-muted border-t border-[var(--tempo-border)] first:rounded-tl-xl last:rounded-tr-xl"
                    >
                        No join requests found.
                    </TableCell>
                </TableRow>
            )
        }

        return requests.map((req, index) => {
            const isFirstRow = index === 0
            const borderClass = isFirstRow ? "border-t border-[var(--tempo-border)]" : ""
            const inProgress = actionInProgressId === req.id
            const isConfirmingCancel = confirmCancelRequestId === req.id

            const statusClass = req.status === "approved"
                ? "tempo-status-success"
                : req.status === "pending"
                    ? "tempo-status-warning"
                    : req.status === "rejected"
                        ? "tempo-status-error"
                        : req.status === "expired"
                            ? "tempo-status-neutral"
                            : "tempo-status-neutral"

            return (
                <React.Fragment key={req.id}>
                    <TableRow className="h-12 border-none hover:bg-muted/80">
                        <TableCell className={`w-[180px] px-4 text-[13px] tempo-mono tempo-muted truncate ${borderClass} ${isFirstRow ? "first:rounded-tl-xl" : ""}`} title={req.orgName}>
                            <span className="block truncate text-[13px] text-foreground/85">{req.orgName}</span>
                        </TableCell>
                        <TableCell className={`w-[220px] px-4 text-[13px] tempo-mono tempo-muted truncate ${borderClass}`} title={req.orgSlug}>
                            <span className="block truncate">{req.orgSlug}</span>
                        </TableCell>
                        <TableCell className={`w-[140px] px-4 ${borderClass}`}>
                            <span className={`inline-flex items-center text-[10px] font-medium uppercase tracking-wide ${statusClass}`}>
                                {req.status}
                            </span>
                        </TableCell>
                        <TableCell className={`w-[180px] px-4 text-[13px] tempo-mono tempo-muted ${borderClass}`}>
                            {formatDate(req.createdAt)}
                        </TableCell>
                        <TableCell className={`w-[250px] px-4 text-[13px] tempo-muted max-w-[250px] truncate ${borderClass}`}>
                            <TruncatedWithTooltip value={req.message} fallback="—" />
                        </TableCell>
                        <TableCell className={`w-[150px] px-4 text-[13px] tempo-mono tempo-muted ${borderClass}`}>
                            {formatDate(req.decidedAt)}
                        </TableCell>
                        <TableCell className={`w-[200px] px-4 text-right ${borderClass} ${isFirstRow ? "last:rounded-tr-xl" : ""}`}>
                            {req.status === "pending" ? (
                                <div className="inline-flex w-[150px] items-center justify-end gap-2">
                                    {isConfirmingCancel ? (
                                        <>
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => void handleCancel(req.id)}
                                                disabled={inProgress}
                                                className="h-8 px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 hover:text-red-600 disabled:text-muted-foreground cursor-pointer"
                                            >
                                                {inProgress ? (
                                                    <>
                                                        <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                                                        Withdrawing...
                                                    </>
                                                ) : (
                                                    "Confirm"
                                                )}
                                            </Button>
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => setConfirmCancelRequestId(null)}
                                                disabled={inProgress}
                                                className="h-8 px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 cursor-pointer"
                                            >
                                                Cancel
                                            </Button>
                                        </>
                                    ) : (
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => setConfirmCancelRequestId(req.id)}
                                            disabled={inProgress}
                                            className="h-8 px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 hover:text-red-600 disabled:text-muted-foreground cursor-pointer"
                                        >
                                            Withdraw
                                        </Button>
                                    )}
                                </div>
                            ) : (
                                <span className="text-[12px] tempo-muted">-</span>
                            )}
                        </TableCell>
                    </TableRow>
                    {index < requests.length - 1 ? (
                        <tr>
                            <td colSpan={7} className="p-0">
                                <div className="tempo-divider-dashed" />
                            </td>
                        </tr>
                    ) : null}
                </React.Fragment>
            )
        })
    }

    return (
        <div className="flex min-h-screen flex-col bg-background">
            <Header organizations={organizations || []} />
            <div className="w-full min-w-0 mx-auto max-w-[800px] min-[1240px]:max-w-[1400px] pb-16 px-4">
                <main className="bg-background tempo-border rounded-xl overflow-hidden">
                    <div className="h-14 flex items-center justify-between px-4 bg-background">
                        <h1 className="tempo-text-card-title">My Requests</h1>
                        <div className="flex items-center gap-2">
                            <Button
                                variant="ghost"
                                className="h-8 px-3 tempo-text-action hover:bg-muted/30 cursor-pointer"
                                onClick={() => {
                                    if (canNavigateBack) {
                                        router.back()
                                        return
                                    }

                                    if ((organizations?.length ?? 0) > 0) {
                                        router.push('/')
                                    }
                                }}
                                disabled={!canNavigateBack && (organizations?.length ?? 0) === 0}
                            >
                                {canNavigateBack ? 'Back' : 'Home'}
                            </Button>
                            <Button
                                className="h-8 px-3 tempo-text-action tempo-btn-primary cursor-pointer"
                                onClick={() => setJoinOrgOpen(true)}
                            >
                                Join Organization
                            </Button>
                        </div>
                    </div>

                    <TooltipProvider delayDuration={100} skipDelayDuration={0}>
                    <Table className="table-fixed border-separate border-spacing-0 text-sm">
                        <TableHeader className="[&_tr]:border-none">
                            <TableRow className="hover:bg-transparent border-none">
                                <TableHead className="w-[180px] px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] first:rounded-tl-xl">
                                    Name
                                </TableHead>
                                <TableHead className="w-[220px] px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">
                                    Slug
                                </TableHead>
                                <TableHead className="w-[140px] px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">
                                    Status
                                </TableHead>
                                <TableHead className="w-[180px] px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">
                                    Requested At
                                </TableHead>
                                <TableHead className="w-[250px] px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">
                                    Message
                                </TableHead>
                                <TableHead className="w-[150px] px-4 h-10 tracking-wider text-[13px] tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)]">
                                    Decided At
                                </TableHead>
                                <TableHead className="w-[200px] px-4 h-10 tracking-wider text-[13px] text-right tempo-muted tempo-mono bg-background border-t border-[var(--tempo-border)] last:rounded-tr-xl">
                                    Actions
                                </TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody className="[&_tr]:border-none">{renderRows()}</TableBody>
                    </Table>
                    </TooltipProvider>
                </main>
            </div>
            <JoinOrgModal
                open={joinOrgOpen}
                onOpenChange={setJoinOrgOpen}
                onSuccess={() => {
                    void loadMyRequests()
                }}
            />
        </div>
    )
}
