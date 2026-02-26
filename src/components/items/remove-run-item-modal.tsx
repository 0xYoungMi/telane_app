"use client"

import { useState } from "react"
import { formatUnits } from "viem"
import { Button } from "@/components/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from "@/components/ui/dialog"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import type { Item } from "@/lib/api/runs"

interface RemoveRunItemModalProps {
    isOpen: boolean
    item: Item | null
    tokenDecimals: number
    onClose: () => void
    onConfirm: (itemId: string) => Promise<void> | void
}

export function RemoveRunItemModal({
    isOpen,
    item,
    tokenDecimals,
    onClose,
    onConfirm,
}: RemoveRunItemModalProps) {
    const [submitting, setSubmitting] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const handleClose = () => {
        if (submitting) return
        setError(null)
        onClose()
    }

    const handleConfirm = async () => {
        if (!item) return
        setSubmitting(true)
        setError(null)
        try {
            await onConfirm(item.id)
            setError(null)
            onClose()
        } catch (err: unknown) {
            console.error("Failed to remove run item:", err)
            setError(err instanceof Error ? err.message : "Failed to remove item. Please retry.")
        } finally {
            setSubmitting(false)
        }
    }

    return (
        <Dialog
            open={isOpen}
            onOpenChange={(open) => {
                if (!open) handleClose()
            }}
        >
            <DialogContent showCloseButton={false} className="p-0 border-none bg-transparent shadow-none max-w-none w-full">
                <DialogTitle className="sr-only">Remove Item</DialogTitle>
                <DialogDescription className="sr-only">
                    Confirm removing one recipient item from this payroll run.
                </DialogDescription>
                <Card className="w-full max-w-none tempo-popover shadow-none gap-0">
                    <CardHeader className="px-6 pb-5">
                        <CardTitle className="tempo-text-card-title">Remove Item</CardTitle>
                        <CardDescription className="tempo-text-body">
                            This action will remove the selected recipient entry from this run.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="px-6 pb-0 tempo-t-border rounded-t-xl">
                        <div className="pt-6 pb-6 space-y-2">
                            <div className="tempo-text-field-label">Recipient Address</div>
                            <div className="text-[13px] font-mono text-foreground/90 break-all">
                                {item?.payeeAddress ?? "—"}
                            </div>
                            <div className="tempo-text-field-label pt-2">Amount</div>
                            <div className="text-[13px] font-mono text-foreground/90">
                                {item ? formatUnits(BigInt(item.amount ?? 0), tokenDecimals) : "—"}
                            </div>
                            <div className="tempo-text-field-label pt-2">Reference</div>
                            <div className="text-[13px] text-foreground/90 break-all">
                                {item?.reference?.trim() ? item.reference : "—"}
                            </div>
                            {error ? <div className="text-[12px] text-destructive pt-2">{error}</div> : null}
                        </div>
                    </CardContent>
                    <CardFooter className="tempo-t-border rounded-t-xl px-6 pt-6">
                        <div className="flex justify-end gap-3 w-full">
                            <Button
                                variant="ghost"
                                onClick={handleClose}
                                disabled={submitting}
                                className="h-8 px-3 tempo-text-action hover:bg-muted/50 cursor-pointer"
                            >
                                Cancel
                            </Button>
                            <Button
                                onClick={() => void handleConfirm()}
                                disabled={submitting || !item}
                                className="h-8 px-3 tempo-btn-primary tempo-text-action cursor-pointer"
                            >
                                {submitting ? "Removing..." : "Remove"}
                            </Button>
                        </div>
                    </CardFooter>
                </Card>
            </DialogContent>
        </Dialog>
    )
}
