"use client"

import { useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"

interface DeleteRunModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    runId: string
    period: string
    purpose: string
    isSubmitting: boolean
    errorMessage?: string | null
    onConfirm: () => void
}

export function DeleteRunModal({
    open,
    onOpenChange,
    runId,
    period,
    purpose,
    isSubmitting,
    errorMessage,
    onConfirm,
}: DeleteRunModalProps) {
    const [confirmationPeriod, setConfirmationPeriod] = useState("")
    const [confirmedPermanentDelete, setConfirmedPermanentDelete] = useState(false)

    const canSubmit = useMemo(() => {
        return !isSubmitting && confirmationPeriod.trim() === period && confirmedPermanentDelete
    }, [confirmationPeriod, confirmedPermanentDelete, isSubmitting, period])

    const handleClose = () => {
        if (isSubmitting) return
        setConfirmationPeriod("")
        setConfirmedPermanentDelete(false)
        onOpenChange(false)
    }

    const handleConfirm = () => {
        if (!canSubmit) return
        onConfirm()
    }

    return (
        <Dialog
            open={open}
            onOpenChange={(next) => {
                if (next) {
                    setConfirmationPeriod("")
                    setConfirmedPermanentDelete(false)
                    onOpenChange(true)
                    return
                }
                handleClose()
            }}
        >
            <DialogContent showCloseButton={false} className="p-0 border-none bg-transparent shadow-none max-w-none w-full">
                <DialogTitle className="sr-only">Delete run</DialogTitle>
                <DialogDescription className="sr-only">
                    Confirm run deletion.
                </DialogDescription>
                <Card className="w-full max-w-none tempo-popover shadow-none gap-0">
                    <CardHeader className="px-6 pb-5">
                        <CardTitle className="tempo-text-card-title">Delete Run</CardTitle>
                        <CardDescription className="tempo-text-body">
                            This action will permanently delete the draft run and all draft items. This cannot be undone.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="px-6 pb-0 tempo-t-border rounded-t-xl">
                        <div className="pt-6 pb-6 space-y-4">
                            <div className="space-y-1">
                                <p className="text-[12px] tempo-muted">Period</p>
                                <p className="text-[14px] tempo-mono">{period}</p>
                                <p className="text-[12px] tempo-muted pt-1">Purpose</p>
                                <p className="text-[14px] tempo-mono">{purpose.toUpperCase()}</p>
                                <p className="text-[10px] tempo-muted pt-1">ID</p>
                                <p className="text-[10px] tempo-muted font-mono break-all">{runId}</p>
                            </div>
                            <div className="space-y-2">
                                <p className="text-[12px] tempo-muted">
                                    Type <span className="tempo-mono">{period}</span> to confirm.
                                </p>
                                <Input
                                    value={confirmationPeriod}
                                    onChange={(event) => setConfirmationPeriod(event.target.value)}
                                    className="h-10 text-[14px] shadow-none tempo-input"
                                    placeholder={period}
                                    disabled={isSubmitting}
                                />
                            </div>
                            <label className="flex items-center gap-2 text-[12px] tempo-muted select-none">
                                <input
                                    type="checkbox"
                                    className="h-3.5 w-3.5 accent-foreground"
                                    checked={confirmedPermanentDelete}
                                    onChange={(event) => setConfirmedPermanentDelete(event.target.checked)}
                                    disabled={isSubmitting}
                                />
                                <span>I understand this action is permanent.</span>
                            </label>
                            {errorMessage ? (
                                <p className="text-[12px] text-red-500">{errorMessage}</p>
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
                                variant="outline"
                                className="h-8 px-3 tempo-text-action cursor-pointer border-destructive/50 text-destructive hover:text-destructive/90 hover:bg-destructive/5 hover:border-destructive/70"
                                onClick={handleConfirm}
                                disabled={!canSubmit}
                            >
                                {isSubmitting ? "Deleting..." : "Delete Run"}
                            </Button>
                        </div>
                    </CardFooter>
                </Card>
            </DialogContent>
        </Dialog>
    )
}
