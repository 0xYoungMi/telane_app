"use client"

import { useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from "@/components/ui/dialog"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { createPayees } from "@/lib/api/payees"
import { BadRequestError, ConflictError, ForbiddenError, ServerError, UnauthorizedError } from "@/lib/api/client"
import { useToastStore } from "@/stores/toast-store"

interface AddPayeeModalProps {
    orgId: string
    isOpen: boolean
    onClose: () => void
    onSuccess: (payload: { id: string; address: string; label?: string; tags: string[] }) => void
}

export function AddPayeeModal({ orgId, isOpen, onClose, onSuccess }: AddPayeeModalProps) {
    const pushToast = useToastStore((state) => state.pushToast)
    const [address, setAddress] = useState("")
    const [label, setLabel] = useState("")
    const [tagsInput, setTagsInput] = useState("")
    const [submitting, setSubmitting] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [submitAttempted, setSubmitAttempted] = useState(false)

    const parsedTags = useMemo(() => (
        tagsInput
            .split("|")
            .map((tag) => tag.trim())
            .filter((tag) => tag.length > 0)
    ), [tagsInput])

    const validationError = useMemo(() => {
        const normalizedAddress = address.trim()
        if (!normalizedAddress) return "Address is required"
        if (!/^0x[a-fA-F0-9]{40}$/.test(normalizedAddress)) return "Address must be a valid EVM address"
        if (label.trim().length > 120) return "Label is too long (max 120)"
        if (parsedTags.length > 20) return "Tags exceed max count (20)"
        if (parsedTags.some((tag) => tag.length > 64)) return "Each tag must be <= 64 chars"
        return null
    }, [address, label, parsedTags])

    const resetForm = () => {
        setAddress("")
        setLabel("")
        setTagsInput("")
        setError(null)
        setSubmitAttempted(false)
    }

    const handleClose = () => {
        resetForm()
        onClose()
    }

    const handleSubmit = async () => {
        setSubmitAttempted(true)
        if (validationError) return

        setSubmitting(true)
        setError(null)
        try {
            const normalizedAddress = address.trim().toLowerCase()
            const normalizedLabel = label.trim()
            const result = await createPayees({
                orgId,
                items: [{
                    address: normalizedAddress,
                    label: normalizedLabel || undefined,
                    tags: parsedTags,
                }],
            })

            const firstId = result.ids[0]
            if (!firstId) {
                setError("Create succeeded but no id returned")
                return
            }

            onSuccess({
                id: firstId,
                address: normalizedAddress,
                label: normalizedLabel || undefined,
                tags: parsedTags,
            })
            handleClose()
        } catch (err: unknown) {
            console.error("Failed to create payee:", err)
            setError("Failed to create payee. Please retry.")
            if (err instanceof ConflictError || err instanceof ForbiddenError) {
                pushToast({
                    tone: "error",
                    title: "Add payee failed",
                    description: err.message,
                })
            } else if (err instanceof UnauthorizedError) {
                pushToast({
                    tone: "error",
                    title: "Add payee failed",
                    description: "Please sign in again.",
                })
            } else if (err instanceof BadRequestError) {
                pushToast({
                    tone: "error",
                    title: "Add payee failed",
                    description: "Invalid input. Please check the form.",
                })
            } else if (err instanceof ServerError) {
                pushToast({
                    tone: "error",
                    title: "Add payee failed",
                    description: "Server error. Please retry in a moment.",
                })
            } else {
                pushToast({
                    tone: "error",
                    title: "Add payee failed",
                    description: "Unexpected error. Please retry.",
                })
            }
        } finally {
            setSubmitting(false)
        }
    }

    return (
        <Dialog open={isOpen} onOpenChange={(open) => {
            if (!open) handleClose()
        }}>
            <DialogContent showCloseButton={false} className="p-0 border-none bg-transparent shadow-none max-w-none w-full">
                <DialogTitle className="sr-only">Add Payee</DialogTitle>
                <DialogDescription className="sr-only">
                    Add one payee to the organization address book.
                </DialogDescription>
                <Card className="w-full max-w-none tempo-popover shadow-none gap-0">
                    <CardHeader className="px-6 pb-5">
                        <CardTitle className="tempo-text-card-title">Add Payee</CardTitle>
                        <CardDescription className="tempo-text-body">
                            Address is required. Label and tags are optional.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="px-6 pb-0 tempo-t-border rounded-t-xl">
                        <div className="pt-6 pb-6 space-y-4">
                        <div>
                            <div className="tempo-text-field-label">Address</div>
                            <Input
                                value={address}
                                onChange={(e) => {
                                    setAddress(e.target.value)
                                    setError(null)
                                }}
                                placeholder="0x..."
                                className="h-9 mt-2 text-[13px] font-mono shadow-none"
                                disabled={submitting}
                            />
                        </div>
                        <div>
                            <div className="tempo-text-field-label">Label (optional)</div>
                            <Input
                                value={label}
                                onChange={(e) => {
                                    setLabel(e.target.value)
                                    setError(null)
                                }}
                                placeholder="e.g. Marketing wallet"
                                className="h-9 mt-2 text-[13px] shadow-none"
                                maxLength={120}
                                disabled={submitting}
                            />
                        </div>
                        <div>
                            <div className="tempo-text-field-label">Tags (optional)</div>
                            <Input
                                value={tagsInput}
                                onChange={(e) => {
                                    setTagsInput(e.target.value)
                                    setError(null)
                                }}
                                placeholder="team | payroll"
                                className="h-9 mt-2 text-[13px] shadow-none"
                                disabled={submitting}
                            />
                        </div>
                        {submitAttempted && validationError ? <div className="text-[12px] text-destructive">{validationError}</div> : null}
                        {!validationError && error ? <div className="text-[12px] text-destructive">{error}</div> : null}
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
                            onClick={() => void handleSubmit()}
                            disabled={submitting || Boolean(validationError)}
                            className="h-8 px-3 tempo-btn-primary tempo-text-action cursor-pointer"
                        >
                            {submitting ? "Adding..." : "Add"}
                        </Button>
                        </div>
                    </CardFooter>
                </Card>
            </DialogContent>
        </Dialog>
    )
}
