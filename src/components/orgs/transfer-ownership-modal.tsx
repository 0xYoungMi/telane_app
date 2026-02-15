"use client"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { OrgMember } from "@/lib/api/org"

interface TransferOwnershipModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    targetMember: OrgMember | null
    isSubmitting: boolean
    onConfirm: () => void
}

export function TransferOwnershipModal({
    open,
    onOpenChange,
    targetMember,
    isSubmitting,
    onConfirm,
}: TransferOwnershipModalProps) {
    const targetLabel = targetMember?.name || targetMember?.email || "this member"

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="w-[420px] p-0 tempo-popover rounded-xl shadow-none" showCloseButton={false}>
                <div className="px-6 pt-6 pb-2">
                    <DialogHeader className="text-left">
                        <DialogTitle className="text-[22px] leading-tight font-semibold text-foreground">
                            Transfer ownership
                        </DialogTitle>
                        <DialogDescription className="text-[14px] tempo-muted">
                            Transfer owner role to {targetLabel}. You will lose owner permissions after this action.
                        </DialogDescription>
                    </DialogHeader>
                </div>
                <DialogFooter className="p-4 tempo-t-border rounded-xl bg-background" showCloseButton={false}>
                    <Button
                        variant="ghost"
                        className="tempo-btn-ghost cursor-pointer"
                        onClick={() => onOpenChange(false)}
                        disabled={isSubmitting}
                    >
                        Cancel
                    </Button>
                    <Button
                        className="tempo-btn-primary cursor-pointer"
                        onClick={onConfirm}
                        disabled={isSubmitting}
                    >
                        {isSubmitting ? "Transferring..." : "Transfer"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}

