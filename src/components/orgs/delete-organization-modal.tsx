"use client"

import { useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"

interface DeleteOrganizationModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    organizationName: string
    organizationSlug: string
    isSubmitting: boolean
    errorMessage?: string | null
    onConfirm: () => void
}

export function DeleteOrganizationModal({
    open,
    onOpenChange,
    organizationName,
    organizationSlug,
    isSubmitting,
    errorMessage,
    onConfirm,
}: DeleteOrganizationModalProps) {
    const [confirmationName, setConfirmationName] = useState("")

    const canSubmit = useMemo(() => {
        return !isSubmitting && confirmationName.trim() === organizationName
    }, [confirmationName, isSubmitting, organizationName])

    const handleClose = () => {
        if (isSubmitting) return
        setConfirmationName("")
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
                    setConfirmationName("")
                    onOpenChange(true)
                    return
                }
                handleClose()
            }}
        >
            <DialogContent showCloseButton={false} className="p-0 border-none bg-transparent shadow-none max-w-none w-full">
                <DialogTitle className="sr-only">Delete organization</DialogTitle>
                <DialogDescription className="sr-only">
                    Confirm organization deletion.
                </DialogDescription>
                <Card className="w-full max-w-none tempo-popover shadow-none gap-0">
                    <CardHeader className="px-6 pb-5">
                        <CardTitle className="tempo-text-card-title">Delete Organization</CardTitle>
                        <CardDescription className="tempo-text-body">
                            This will mark the organization as deleted and revoke member access. This action cannot be undone.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="px-6 pb-0 tempo-t-border rounded-t-xl">
                        <div className="pt-6 pb-6 space-y-4">
                            <div className="space-y-1">
                                <p className="text-[12px] tempo-muted">Organization</p>
                                <p className="text-[14px] tempo-mono">{organizationName}</p>
                                <p className="text-[12px] tempo-muted">{organizationSlug}</p>
                            </div>
                            <div className="space-y-2">
                                <p className="text-[12px] tempo-muted">
                                    Type <span className="tempo-mono">{organizationName}</span> to confirm.
                                </p>
                                <Input
                                    value={confirmationName}
                                    onChange={(event) => setConfirmationName(event.target.value)}
                                    className="h-10 text-[14px] shadow-none tempo-input"
                                    placeholder={organizationName}
                                    disabled={isSubmitting}
                                />
                            </div>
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
                                className="h-8 px-3 tempo-text-action cursor-pointer bg-red-600 text-white hover:bg-red-700"
                                onClick={handleConfirm}
                                disabled={!canSubmit}
                            >
                                {isSubmitting ? "Deleting..." : "Delete Organization"}
                            </Button>
                        </div>
                    </CardFooter>
                </Card>
            </DialogContent>
        </Dialog>
    )
}
