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

export type NewRunItemInput = {
    payeeAddress: string
    amount: string
    reference: string
    note?: string
}

interface AddRunItemModalProps {
    isOpen: boolean
    onClose: () => void
    onSubmit: (payload: NewRunItemInput) => Promise<void> | void
    tokenDecimals: number
    allowReferenceInput?: boolean
}

export function AddRunItemModal({
    isOpen,
    onClose,
    onSubmit,
    tokenDecimals,
    allowReferenceInput = true,
}: AddRunItemModalProps) {
    const [payeeAddress, setPayeeAddress] = useState("")
    const [amount, setAmount] = useState("")
    const [reference, setReference] = useState("")
    const [note, setNote] = useState("")
    const [submitting, setSubmitting] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [submitAttempted, setSubmitAttempted] = useState(false)

    const validationError = useMemo(() => {
        const normalizedAddress = payeeAddress.trim()
        if (!normalizedAddress) return "Recipient address is required"
        if (!/^0x[a-fA-F0-9]{40}$/.test(normalizedAddress)) return "Recipient address must be a valid EVM address"

        const normalizedAmount = amount.trim()
        if (!normalizedAmount) return "Amount is required"
        if (!/^[0-9]+(\.[0-9]+)?$/.test(normalizedAmount)) return "Amount must be a positive number"
        if (Number(normalizedAmount) <= 0) return "Amount must be greater than 0"

        const decimals = normalizedAmount.split(".")[1] ?? ""
        if (decimals.length > tokenDecimals) {
            return `Amount precision exceeds token decimals (${tokenDecimals})`
        }

        if (reference.length > 120) return "Reference is too long (max 120)"
        if (note.length > 200) return "Note is too long (max 200)"

        return null
    }, [amount, note, payeeAddress, reference, tokenDecimals])

    const resetForm = () => {
        setPayeeAddress("")
        setAmount("")
        setReference("")
        setNote("")
        setError(null)
        setSubmitAttempted(false)
    }

    const handleClose = (force = false) => {
        if (!force && submitting) return
        resetForm()
        onClose()
    }

    const handleSubmit = async () => {
        setSubmitAttempted(true)
        if (validationError) return

        setSubmitting(true)
        setError(null)
        try {
            await onSubmit({
                payeeAddress: payeeAddress.trim(),
                amount: amount.trim(),
                reference: reference.trim(),
                note: note.trim() || undefined,
            })
            handleClose(true)
        } catch (err: unknown) {
            console.error("Failed to add run item:", err)
            setError(err instanceof Error ? err.message : "Failed to add item. Please retry.")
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
                <DialogTitle className="sr-only">Add Item</DialogTitle>
                <DialogDescription className="sr-only">
                    Add one recipient item to this payroll run.
                </DialogDescription>
                <Card className="w-full max-w-none tempo-popover shadow-none gap-0">
                    <CardHeader className="px-6 pb-5">
                        <CardTitle className="tempo-text-card-title">Add Item</CardTitle>
                        <CardDescription className="tempo-text-body">
                            Add one recipient entry to this run.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="px-6 pb-0 tempo-t-border rounded-t-xl">
                        <div className="pt-6 pb-6 space-y-4">
                            <div>
                                <div className="tempo-text-field-label">Recipient Address</div>
                                <Input
                                    value={payeeAddress}
                                    onChange={(e) => {
                                        setPayeeAddress(e.target.value)
                                        setError(null)
                                    }}
                                    placeholder="0x..."
                                    className="h-9 mt-2 text-[13px] font-mono shadow-none"
                                    disabled={submitting}
                                />
                            </div>
                            <div>
                                <div className="tempo-text-field-label">Amount</div>
                                <Input
                                    value={amount}
                                    onChange={(e) => {
                                        setAmount(e.target.value)
                                        setError(null)
                                    }}
                                    placeholder="e.g. 100.25"
                                    className="h-9 mt-2 text-[13px] font-mono shadow-none"
                                    disabled={submitting}
                                />
                            </div>
                            <div>
                                <div className="tempo-text-field-label">Reference (optional)</div>
                                <Input
                                    value={reference}
                                    onChange={(e) => {
                                        setReference(e.target.value)
                                        setError(null)
                                    }}
                                    placeholder={allowReferenceInput ? "e.g. REF-2026-0001" : "Available on Pro / Unlimited"}
                                    className="h-9 mt-2 text-[13px] shadow-none"
                                    maxLength={120}
                                    disabled={submitting || !allowReferenceInput}
                                />
                            </div>
                            <div>
                                <div className="tempo-text-field-label">Note (optional)</div>
                                <Input
                                    value={note}
                                    onChange={(e) => {
                                        setNote(e.target.value)
                                        setError(null)
                                    }}
                                    placeholder="Note"
                                    className="h-9 mt-2 text-[13px] shadow-none"
                                    maxLength={200}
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
                                onClick={() => handleClose()}
                                disabled={submitting}
                                className="h-8 px-3 tempo-text-action hover:bg-muted/50 cursor-pointer"
                            >
                                Cancel
                            </Button>
                            <Button
                                onClick={() => void handleSubmit()}
                                disabled={submitting}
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
