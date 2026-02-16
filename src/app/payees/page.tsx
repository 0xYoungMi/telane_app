"use client"

import React, { useEffect, useMemo, useState } from "react"
import dayjs from "dayjs"
import { Layout } from "@/components/layout/layout"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Skeleton } from "@/components/ui/skeleton"
import { deletePayees, listPayees, updatePayees, type Payee } from "@/lib/api/payees"
import { useOrgStore } from "@/stores/use-org-store"
import { useToastStore } from "@/stores/toast-store"
import { CopyButton } from "@/components/common/copy-button"
import type { Role } from "@/lib/api/org"
import { Input } from "@/components/ui/input"
import { Loader2 } from "lucide-react"
import { ImportPayeesModal } from "@/components/payees/import-payees-modal"
import { AddPayeeModal } from "@/components/payees/add-payee-modal"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { PaginationSimple } from "@/components/ui/pagination-simple"

const PAYEES_PER_PAGE = 50

function formatDate(dateString: string | null | undefined): string {
    if (!dateString) return "-"
    return dayjs(dateString).format("YYYY年M月D日 HH:mm")
}

export default function PayeesPage() {
    const { currentOrgId, organizations } = useOrgStore()
    const pushToast = useToastStore((state) => state.pushToast)
    const [payees, setPayees] = useState<Payee[]>([])
    const [loading, setLoading] = useState(false)
    const [currentPage, setCurrentPage] = useState(1)
    const [totalPayees, setTotalPayees] = useState(0)
    const [editingAddress, setEditingAddress] = useState<string | null>(null)
    const [editingLabel, setEditingLabel] = useState("")
    const [savingAddress, setSavingAddress] = useState<string | null>(null)
    const [confirmRemoveAddress, setConfirmRemoveAddress] = useState<string | null>(null)
    const [removingAddress, setRemovingAddress] = useState<string | null>(null)
    const [isImportModalOpen, setIsImportModalOpen] = useState(false)
    const [isAddModalOpen, setIsAddModalOpen] = useState(false)

    const currentOrgRole = useMemo<Role | undefined>(() => {
        if (!currentOrgId) return undefined
        return organizations.find((org) => org.id === currentOrgId)?.role
    }, [organizations, currentOrgId])

    const canManagePayees = currentOrgRole === "owner" || currentOrgRole === "executor"

    useEffect(() => {
        setCurrentPage(1)
    }, [currentOrgId])

    const refreshPayees = async (orgId: string, page: number = currentPage) => {
        const offset = (page - 1) * PAYEES_PER_PAGE
        const response = await listPayees({
            orgId,
            limit: PAYEES_PER_PAGE,
            offset,
        })
        setPayees(response.items)
        setTotalPayees(response.total)
    }

    useEffect(() => {
        let cancelled = false

        const load = async () => {
            if (!currentOrgId) {
                setPayees([])
                setTotalPayees(0)
                setCurrentPage(1)
                return
            }

            setLoading(true)
            try {
                const offset = (currentPage - 1) * PAYEES_PER_PAGE
                const response = await listPayees({
                    orgId: currentOrgId,
                    limit: PAYEES_PER_PAGE,
                    offset,
                })
                if (cancelled) return

                const totalPages = Math.max(1, Math.ceil((response.total || 0) / PAYEES_PER_PAGE))
                if (response.total > 0 && currentPage > totalPages) {
                    setCurrentPage(totalPages)
                    return
                }

                setPayees(response.items)
                setTotalPayees(response.total)
            } catch (error) {
                console.error("Failed to fetch payees:", error)
                if (!cancelled) {
                    setPayees([])
                    setTotalPayees(0)
                    pushToast({
                        tone: "error",
                        title: "Failed to load payees",
                        description: "Please retry in a moment.",
                    })
                }
            } finally {
                if (!cancelled) setLoading(false)
            }
        }

        void load()
        return () => {
            cancelled = true
        }
    }, [currentOrgId, currentPage, pushToast])

    const startEdit = (payee: Payee) => {
        setEditingAddress(payee.address)
        setEditingLabel(payee.label ?? "")
        setConfirmRemoveAddress(null)
    }

    const cancelEdit = () => {
        setEditingAddress(null)
        setEditingLabel("")
    }

    const handleSave = async (address: string) => {
        if (!currentOrgId) return
        const normalizedLabel = editingLabel.trim()

        if (normalizedLabel.length > 120) {
            pushToast({
                tone: "error",
                title: "Invalid label",
                description: "Label must be at most 120 characters.",
            })
            return
        }

        setSavingAddress(address)
        try {
            await updatePayees({
                orgId: currentOrgId,
                items: [{
                    address,
                    label: normalizedLabel || undefined,
                }],
            })

            setPayees((prev) => prev.map((item) => (
                item.address === address
                    ? {
                        ...item,
                        label: normalizedLabel || undefined,
                    }
                    : item
            )))

            cancelEdit()
        } catch (error) {
            console.error("Failed to update payee:", error)
            pushToast({
                tone: "error",
                title: "Failed to update payee",
                description: "Please check inputs and retry.",
            })
        } finally {
            setSavingAddress(null)
        }
    }

    const handleRemove = async (address: string) => {
        if (!currentOrgId) return
        setRemovingAddress(address)
        try {
            await deletePayees({
                orgId: currentOrgId,
                addresses: [address],
                disabledReason: "removed_by_owner_or_executor",
            })

            setPayees((prev) => prev.filter((item) => item.address !== address))
            setConfirmRemoveAddress(null)
            if (editingAddress === address) {
                cancelEdit()
            }
        } catch (error) {
            console.error("Failed to remove payee:", error)
            pushToast({
                tone: "error",
                title: "Failed to remove payee",
                description: "Please retry.",
            })
        } finally {
            setRemovingAddress(null)
        }
    }

    const totalPages = Math.max(1, Math.ceil(totalPayees / PAYEES_PER_PAGE))
    const shouldShowPagination = Boolean(currentOrgId) && totalPages > 1

    return (
        <Layout>
            <div>
                        <div className="h-14 flex items-center justify-between px-4 bg-background">
                            <h1 className="tempo-text-card-title">Payees</h1>
                            <div className="flex items-center justify-end gap-2 shrink-0">
                                <Button
                                    variant="outline"
                                    disabled={!canManagePayees || !currentOrgId}
                                    onClick={() => setIsImportModalOpen(true)}
                                    className="tempo-btn-secondary cursor-pointer"
                                >
                                    Import
                                </Button>
                                <Button
                                    disabled={!canManagePayees || !currentOrgId}
                                    onClick={() => setIsAddModalOpen(true)}
                                    className="tempo-btn-primary cursor-pointer"
                                >
                                    Add Payee
                                </Button>
                            </div>
                        </div>
                        <TooltipProvider>
                            <Table className="border-separate border-spacing-0 text-sm">
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="w-[520px] px-4 h-10 text-[13px] tempo-mono tempo-muted border-t border-[var(--tempo-border)] first:rounded-tl-xl">Address</TableHead>
                                        <TableHead className="w-[260px] px-4 h-10 text-[13px] tempo-mono tempo-muted border-t border-[var(--tempo-border)]">Label</TableHead>
                                        <TableHead className="w-[210px] px-4 h-10 text-[13px] tempo-mono tempo-muted border-t border-[var(--tempo-border)]">Created At</TableHead>
                                        <TableHead
                                            className="w-[200px] px-4 h-10 text-right text-[13px] tempo-mono tempo-muted border-t border-[var(--tempo-border)] last:rounded-tr-xl"
                                            style={{ width: 200, minWidth: 200, maxWidth: 200 }}
                                        >
                                            Actions
                                        </TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody className="[&_tr]:border-none">
                                {!currentOrgId ? (
                                    <TableRow className="h-12 border-none hover:bg-transparent">
                                        <TableCell colSpan={4} className="text-center tempo-muted py-12 border-t border-[var(--tempo-border)] first:rounded-tl-xl last:rounded-tr-xl">
                                            Please select an organization.
                                        </TableCell>
                                    </TableRow>
                                ) : loading ? (
                                    Array.from({ length: 3 }).map((_, index) => (
                                        <React.Fragment key={`payees-skeleton-${index}`}>
                                            <TableRow className="h-12 border-none">
                                                <TableCell className={`w-[520px] px-4 ${index === 0 ? "border-t border-[var(--tempo-border)] first:rounded-tl-xl" : ""}`}>
                                                    <Skeleton className="h-4 w-[460px]" />
                                                </TableCell>
                                                <TableCell className={`w-[260px] px-4 ${index === 0 ? "border-t border-[var(--tempo-border)]" : ""}`}>
                                                    <Skeleton className="h-4 w-[180px]" />
                                                </TableCell>
                                                <TableCell className={`w-[210px] px-4 ${index === 0 ? "border-t border-[var(--tempo-border)]" : ""}`}>
                                                    <Skeleton className="h-4 w-[120px]" />
                                                </TableCell>
                                                <TableCell
                                                    className={`w-[200px] px-4 text-right ${index === 0 ? "border-t border-[var(--tempo-border)] last:rounded-tr-xl" : ""}`}
                                                    style={{ width: 200, minWidth: 200, maxWidth: 200 }}
                                                >
                                                    <Skeleton className="ml-auto h-4 w-[140px]" />
                                                </TableCell>
                                            </TableRow>
                                            {index < 2 ? (
                                                <tr>
                                                    <td colSpan={4} className="p-0">
                                                        <div className="tempo-divider-dashed" />
                                                    </td>
                                                </tr>
                                            ) : null}
                                        </React.Fragment>
                                    ))
                                ) : payees.length === 0 ? (
                                    <TableRow className="h-12 border-none hover:bg-transparent">
                                        <TableCell colSpan={4} className="text-center tempo-muted py-12 border-t border-[var(--tempo-border)] first:rounded-tl-xl last:rounded-tr-xl">
                                            <div className="space-y-4">
                                                <p>No payees found</p>
                                                <Button
                                                    disabled={!canManagePayees}
                                                    variant="outline"
                                                    className="tempo-btn-secondary cursor-pointer"
                                                    onClick={() => setIsAddModalOpen(true)}
                                                >
                                                    Add your first payee
                                                </Button>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    payees.map((payee, index) => (
                                        <React.Fragment key={payee.id}>
                                            <TableRow className="h-12 border-none hover:bg-muted/80">
                                                <TableCell className={`w-[520px] px-4 ${index === 0 ? "border-t border-[var(--tempo-border)] first:rounded-tl-xl" : ""}`}>
                                                    <div className="inline-flex max-w-full items-center gap-2 align-middle">
                                                        <div className="max-w-[430px]">
                                                            <TruncatedWithTooltip value={payee.address} className="font-mono text-[13px] text-foreground/85" />
                                                        </div>
                                                        <CopyButton
                                                            value={payee.address}
                                                            ariaLabel="Copy payee address"
                                                            title="Copy payee address"
                                                        />
                                                    </div>
                                                </TableCell>
                                                <TableCell className={`w-[260px] px-4 text-[13px] text-foreground/85 ${index === 0 ? "border-t border-[var(--tempo-border)]" : ""}`}>
                                                    {editingAddress === payee.address ? (
                                                        <Input
                                                            value={editingLabel}
                                                            onChange={(event) => setEditingLabel(event.target.value)}
                                                            className="h-8 text-[13px]"
                                                            placeholder="Label"
                                                            maxLength={120}
                                                        />
                                                    ) : (
                                                        <TruncatedWithTooltip value={payee.label || "-"} />
                                                    )}
                                                </TableCell>
                                                <TableCell className={`w-[210px] px-4 text-[13px] tempo-mono tempo-muted whitespace-nowrap ${index === 0 ? "border-t border-[var(--tempo-border)]" : ""}`}>
                                                    {formatDate(payee.createdAt)}
                                                </TableCell>
                                                <TableCell
                                                    className={`w-[200px] px-4 text-right ${index === 0 ? "border-t border-[var(--tempo-border)] last:rounded-tr-xl" : ""}`}
                                                    style={{ width: 200, minWidth: 200, maxWidth: 200 }}
                                                >
                                                    {canManagePayees ? (
                                                        <div className="flex w-full items-center justify-end gap-1 whitespace-nowrap">
                                                            {editingAddress === payee.address ? (
                                                                <>
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="sm"
                                                                        disabled={savingAddress === payee.address}
                                                                        className="h-8 w-[72px] px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 hover:text-green-700 cursor-pointer"
                                                                        onClick={() => void handleSave(payee.address)}
                                                                    >
                                                                        {savingAddress === payee.address ? (
                                                                            <>
                                                                                <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                                                                                Saving...
                                                                            </>
                                                                        ) : "Save"}
                                                                    </Button>
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="sm"
                                                                        disabled={savingAddress === payee.address}
                                                                        className="h-8 w-[72px] px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 cursor-pointer"
                                                                        onClick={cancelEdit}
                                                                    >
                                                                        Cancel
                                                                    </Button>
                                                                </>
                                                            ) : confirmRemoveAddress === payee.address ? (
                                                                <>
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="sm"
                                                                        disabled={removingAddress === payee.address}
                                                                        className="h-8 w-[72px] px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 hover:text-red-600 cursor-pointer"
                                                                        onClick={() => void handleRemove(payee.address)}
                                                                    >
                                                                        {removingAddress === payee.address ? (
                                                                            <>
                                                                                <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                                                                                Removing...
                                                                            </>
                                                                        ) : "Confirm"}
                                                                    </Button>
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="sm"
                                                                        disabled={removingAddress === payee.address}
                                                                        className="h-8 w-[72px] px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 cursor-pointer"
                                                                        onClick={() => setConfirmRemoveAddress(null)}
                                                                    >
                                                                        Cancel
                                                                    </Button>
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="sm"
                                                                        className="h-8 w-[72px] px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 cursor-pointer"
                                                                        onClick={() => startEdit(payee)}
                                                                    >
                                                                        Edit
                                                                    </Button>
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="sm"
                                                                        className="h-8 w-[72px] px-2 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 hover:text-red-600 cursor-pointer"
                                                                        onClick={() => setConfirmRemoveAddress(payee.address)}
                                                                    >
                                                                        Remove
                                                                    </Button>
                                                                </>
                                                            )}
                                                        </div>
                                                    ) : (
                                                        <span className="text-[12px] tempo-muted">-</span>
                                                    )}
                                                </TableCell>
                                            </TableRow>
                                            {index < payees.length - 1 ? (
                                                <tr>
                                                    <td colSpan={4} className="p-0">
                                                        <div className="tempo-divider-dashed" />
                                                    </td>
                                                </tr>
                                            ) : null}
                                        </React.Fragment>
                                    ))
                                )}
                                </TableBody>
                            </Table>
                            {shouldShowPagination ? (
                                <div className="px-4">
                                    <PaginationSimple
                                        currentPage={currentPage}
                                        totalPages={totalPages}
                                        hasNext={currentPage < totalPages}
                                        hasPrev={currentPage > 1}
                                        onPageChange={setCurrentPage}
                                        isLoading={loading}
                                        rightContent={
                                            <>
                                                <span className="text-foreground/90">{totalPayees.toLocaleString()}</span>
                                                <span className="tempo-muted ml-1">payees</span>
                                            </>
                                        }
                                    />
                                </div>
                            ) : null}
                        </TooltipProvider>
                    
            </div>
            {currentOrgId ? (
                <ImportPayeesModal
                    orgId={currentOrgId}
                    isOpen={isImportModalOpen}
                    onClose={() => setIsImportModalOpen(false)}
                    onSuccess={async (created) => {
                        setCurrentPage(1)
                        await refreshPayees(currentOrgId, 1)
                        pushToast({
                            tone: "success",
                            title: "Payees imported",
                            description: `Created ${created} payee entries.`,
                        })
                    }}
                />
            ) : null}
            {currentOrgId ? (
                <AddPayeeModal
                    orgId={currentOrgId}
                    isOpen={isAddModalOpen}
                    onClose={() => setIsAddModalOpen(false)}
                    onSuccess={() => {
                        setCurrentPage(1)
                        void refreshPayees(currentOrgId, 1)
                        pushToast({
                            tone: "success",
                            title: "Payee created",
                            description: "Address book updated.",
                        })
                    }}
                />
            ) : null}
        </Layout>
    )
}

function TruncatedWithTooltip({ value, className }: { value: string; className?: string }) {
    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <span className={`block w-full truncate ${className ?? ""}`}>{value}</span>
            </TooltipTrigger>
            <TooltipContent side="bottom" align="start" className="tempo-popover">
                {value}
            </TooltipContent>
        </Tooltip>
    )
}
