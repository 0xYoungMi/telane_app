"use client"

import { useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PayrollRunPurpose, type UpdateRunPayload } from "@/lib/api/runs"

interface UpdateRunModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    initialPeriod: string
    initialPurpose: PayrollRunPurpose
    isSubmitting: boolean
    errorMessage?: string | null
    onConfirm: (payload: UpdateRunPayload) => void
}

const formatPurposeLabel = (purpose: PayrollRunPurpose) =>
    purpose
        .split("_")
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" ")

export function UpdateRunModal({
    open,
    onOpenChange,
    initialPeriod,
    initialPurpose,
    isSubmitting,
    errorMessage,
    onConfirm,
}: UpdateRunModalProps) {
    const [period, setPeriod] = useState(initialPeriod)
    const [purpose, setPurpose] = useState<PayrollRunPurpose>(initialPurpose)

    const canSubmit = useMemo(() => {
        if (isSubmitting) return false
        if (!period.trim()) return false
        const normalizedPeriod = period.trim()
        return normalizedPeriod !== initialPeriod || purpose !== initialPurpose
    }, [initialPeriod, initialPurpose, isSubmitting, period, purpose])

    const handleClose = () => {
        if (isSubmitting) return
        onOpenChange(false)
    }

    return (
        <Dialog
            open={open}
            onOpenChange={(next) => {
                if (next) {
                    setPeriod(initialPeriod)
                    setPurpose(initialPurpose)
                    onOpenChange(true)
                    return
                }
                handleClose()
            }}
        >
            <DialogContent showCloseButton={false} className="p-0 border-none bg-transparent shadow-none max-w-none w-full">
                <DialogTitle className="sr-only">Update run</DialogTitle>
                <DialogDescription className="sr-only">
                    Update draft run period and purpose.
                </DialogDescription>
                <Card className="w-full max-w-none tempo-popover shadow-none gap-0">
                    <CardHeader className="px-6 pb-5">
                        <CardTitle className="tempo-text-card-title">Update Run</CardTitle>
                        <CardDescription className="tempo-text-body">
                            Update draft run period and purpose.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="px-6 pb-0 tempo-t-border rounded-t-xl">
                        <div className="pt-6 pb-6 space-y-4">
                            <div className="space-y-2">
                                <Label className="tempo-text-field-label">Period</Label>
                                <Input
                                    value={period}
                                    onChange={(event) => setPeriod(event.target.value)}
                                    className="h-10 rounded-md border tempo-border bg-background text-sm focus-visible:ring-1 focus-visible:ring-ring"
                                    placeholder="e.g. 2026-03"
                                    disabled={isSubmitting}
                                />
                            </div>
                            <div className="space-y-2">
                                <Label className="tempo-text-field-label">Purpose</Label>
                                <select
                                    value={purpose}
                                    onChange={(event) => setPurpose(event.target.value as PayrollRunPurpose)}
                                    disabled={isSubmitting}
                                    className="flex h-10 w-full rounded-md border tempo-border bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    {Object.values(PayrollRunPurpose).map((item) => (
                                        <option key={item} value={item}>
                                            {formatPurposeLabel(item)}
                                        </option>
                                    ))}
                                </select>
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
                                className="h-8 px-3 tempo-btn-primary tempo-text-action cursor-pointer"
                                disabled={!canSubmit}
                                onClick={() => {
                                    onConfirm({
                                        period: period.trim(),
                                        purpose,
                                    })
                                }}
                            >
                                {isSubmitting ? "Updating..." : "Update Run"}
                            </Button>
                        </div>
                    </CardFooter>
                </Card>
            </DialogContent>
        </Dialog>
    )
}
