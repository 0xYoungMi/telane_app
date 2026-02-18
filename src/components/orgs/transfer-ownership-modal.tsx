"use client"

import { useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { OrgMember } from "@/lib/api/org"

interface TransferOwnershipModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    members: OrgMember[]
    loadingMembers?: boolean
    isSubmitting: boolean
    onConfirm: (targetUserId: string) => void
}

export function TransferOwnershipModal({
    open,
    onOpenChange,
    members,
    loadingMembers = false,
    isSubmitting,
    onConfirm,
}: TransferOwnershipModalProps) {
    const options = useMemo(
        () =>
            members
                .filter((member) => member.status === "active" && member.role !== "owner")
                .map((member) => ({
                    userId: member.userId,
                    label: member.name || member.email || member.userId,
                    subLabel: member.email || member.userId,
                })),
        [members],
    )

    const [selectedUserId, setSelectedUserId] = useState<string>("")

    const canSubmit = selectedUserId.length > 0 && !isSubmitting && !loadingMembers

    const handleClose = () => {
        if (isSubmitting) return
        setSelectedUserId("")
        onOpenChange(false)
    }

    const handleConfirm = () => {
        if (!canSubmit) return
        onConfirm(selectedUserId)
    }

    return (
        <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : handleClose())}>
            <DialogContent showCloseButton={false} className="p-0 border-none bg-transparent shadow-none max-w-none w-full">
                <DialogTitle className="sr-only">Transfer ownership</DialogTitle>
                <DialogDescription className="sr-only">
                    Transfer organization ownership to another active member.
                </DialogDescription>
                <Card className="w-full max-w-none tempo-popover shadow-none gap-0">
                    <CardHeader className="px-6 pb-5">
                        <CardTitle className="tempo-text-card-title">Transfer Ownership</CardTitle>
                        <CardDescription className="tempo-text-body">
                            Select an active member as the new owner. You will lose owner permissions after this action.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="px-6 pb-0 tempo-t-border rounded-t-xl">
                        <div className="pt-6 pb-6 space-y-3">
                            <Select
                                value={selectedUserId}
                                onValueChange={setSelectedUserId}
                                disabled={isSubmitting || loadingMembers || options.length === 0}
                            >
                                <SelectTrigger className="w-full h-10 text-[14px] shadow-none">
                                    <SelectValue
                                        placeholder={
                                            loadingMembers
                                                ? "Loading members..."
                                                : options.length > 0
                                                    ? "Select a member"
                                                    : "No transferable member"
                                        }
                                    />
                                </SelectTrigger>
                                <SelectContent align="start" className="tempo-popover shadow-none">
                                    {options.map((option) => (
                                        <SelectItem key={option.userId} value={option.userId}>
                                            {option.label} ({option.subLabel})
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            {options.length === 0 && !loadingMembers ? (
                                <div className="text-[12px] tempo-muted">No active member available for ownership transfer.</div>
                            ) : null}
                        </div>
                    </CardContent>
                    <CardFooter className="tempo-t-border rounded-t-xl px-6 pt-6">
                        <div className="flex justify-end gap-3 w-full">
                            <Button
                                variant="ghost"
                                className="h-8 px-3 tempo-text-action hover:bg-muted/50 cursor-pointer"
                                onClick={handleClose}
                                disabled={isSubmitting}
                            >
                                Cancel
                            </Button>
                            <Button
                                className="h-8 px-3 tempo-btn-primary tempo-text-action cursor-pointer"
                                onClick={handleConfirm}
                                disabled={!canSubmit}
                            >
                                {isSubmitting ? "Transferring..." : "Transfer"}
                            </Button>
                        </div>
                    </CardFooter>
                </Card>
            </DialogContent>
        </Dialog>
    )
}
