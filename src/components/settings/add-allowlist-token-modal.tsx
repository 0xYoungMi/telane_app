"use client"

import { useEffect, useMemo, useState } from "react"
import { Actions } from "wagmi/tempo"
import { isAddress } from "viem"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { tempoConfig } from "@/components/wallet/wagmi.tempo.config"

export type NewAllowlistTokenInput = {
    symbol: string
    address: string
    decimals: number
}

type AddAllowlistTokenModalProps = {
    open: boolean
    onOpenChange: (open: boolean) => void
    onAddToken: (token: NewAllowlistTokenInput) => Promise<void> | void
}

function getMetadataErrorMessage(error: unknown): string {
    const raw = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? "")
    const message = raw.toLowerCase()

    if (
        message.includes("invalid address") ||
        message.includes("address is invalid") ||
        message.includes("checksum")
    ) {
        return "Contract address must be a valid EVM address"
    }

    if (
        message.includes("execution reverted") ||
        message.includes("contract function execution error") ||
        message.includes("does not exist")
    ) {
        return "Contract is not a valid TIP20 token"
    }

    if (
        message.includes("network error") ||
        message.includes("fetch failed") ||
        message.includes("timeout")
    ) {
        return "Network error while fetching token metadata"
    }

    return "Failed to fetch token metadata"
}

export function AddAllowlistTokenModal({
    open,
    onOpenChange,
    onAddToken,
}: AddAllowlistTokenModalProps) {
    const [address, setAddress] = useState("")
    const [detectedSymbol, setDetectedSymbol] = useState("")
    const [detectedDecimals, setDetectedDecimals] = useState<string>("")
    const [tokenStatus, setTokenStatus] = useState<"idle" | "validating" | "valid" | "invalid">("idle")
    const [tokenError, setTokenError] = useState<string | null>(null)
    const [submitError, setSubmitError] = useState<string | null>(null)
    const [submitting, setSubmitting] = useState(false)
    const [submitAttempted, setSubmitAttempted] = useState(false)
    useEffect(() => {
        const trimmedAddress = address.trim()

        if (!trimmedAddress) {
            setTokenStatus("idle")
            setTokenError(null)
            setDetectedSymbol("")
            setDetectedDecimals("")
            return
        }

        if (!isAddress(trimmedAddress)) {
            setTokenStatus("invalid")
            setTokenError("Contract address must be a valid EVM address")
            setDetectedSymbol("")
            setDetectedDecimals("")
            return
        }

        const timer = window.setTimeout(async () => {
            setTokenStatus("validating")
            setTokenError(null)
            try {
                const metadata = await Actions.token.getMetadata(tempoConfig, {
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    token: trimmedAddress as any,
                })
                setDetectedSymbol(String(metadata.symbol))
                setDetectedDecimals(String(Number(metadata.decimals)))
                setTokenStatus("valid")
            } catch (error) {
                setTokenStatus("invalid")
                setTokenError(getMetadataErrorMessage(error))
                setDetectedSymbol("")
                setDetectedDecimals("")
            }
        }, 500)

        return () => {
            window.clearTimeout(timer)
        }
    }, [address])

    const validationError = useMemo(() => {
        const trimmedAddress = address.trim()

        if (!trimmedAddress) return "Contract address is required"
        if (!isAddress(trimmedAddress)) return "Contract address must be a valid EVM address"
        if (tokenStatus !== "valid") return "Please validate contract metadata before adding"
        if (!detectedSymbol || detectedDecimals === "") return "Token metadata is incomplete"

        return null
    }, [address, tokenStatus, detectedSymbol, detectedDecimals])

    const reset = () => {
        setAddress("")
        setDetectedSymbol("")
        setDetectedDecimals("")
        setTokenStatus("idle")
        setTokenError(null)
        setSubmitError(null)
        setSubmitAttempted(false)
        setSubmitting(false)
    }

    const handleClose = () => {
        reset()
        onOpenChange(false)
    }

    const handleSubmit = async () => {
        setSubmitAttempted(true)
        setSubmitError(null)
        if (validationError) return

        setSubmitting(true)
        try {
            await onAddToken({
                symbol: detectedSymbol,
                address: address.trim(),
                decimals: Number(detectedDecimals),
            })
            handleClose()
        } catch (error) {
            setSubmitError(error instanceof Error ? error.message : "Failed to add token")
        } finally {
            setSubmitting(false)
        }
    }

    return (
        <Dialog open={open} onOpenChange={(next) => {
            if (!next) {
                handleClose()
                return
            }
            onOpenChange(true)
        }}>
            <DialogContent showCloseButton={false} className="p-0 border-none bg-transparent shadow-none max-w-none w-full">
                <DialogTitle className="sr-only">Add Allowlist Token</DialogTitle>
                <DialogDescription className="sr-only">
                    Add a token to organization asset allowlist.
                </DialogDescription>
                <Card className="w-full max-w-none tempo-popover shadow-none gap-0">
                    <CardHeader className="px-6 pb-5">
                        <CardTitle className="tempo-text-card-title">Add Token</CardTitle>
                        <CardDescription className="tempo-text-body">
                            Add one token by symbol and contract address.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="px-6 pb-0 tempo-t-border rounded-t-xl">
                        <div className="pt-6 pb-6 space-y-4">
                            <div>
                                <div className="tempo-text-field-label">Contract Address</div>
                                <Input
                                    value={address}
                                    onChange={(event) => setAddress(event.target.value)}
                                    placeholder="0x..."
                                    className="h-9 mt-2 text-[13px] font-mono shadow-none"
                                    disabled={submitting}
                                />
                            </div>
                            <div>
                                <div className="tempo-text-field-label">Symbol</div>
                                <Input
                                    value={detectedSymbol}
                                    placeholder="—"
                                    className="h-9 mt-2 text-[13px] shadow-none"
                                    disabled
                                />
                            </div>
                            <div>
                                <div className="tempo-text-field-label">Decimals</div>
                                <Input
                                    value={detectedDecimals}
                                    placeholder="—"
                                    className="h-9 mt-2 text-[13px] shadow-none"
                                    disabled
                                />
                            </div>
                            <div
                                className="text-[12px] tempo-muted"
                                role="status"
                                aria-live="polite"
                                aria-atomic="true"
                            >
                                {tokenStatus === "validating" ? "Validating token..." : tokenError}
                            </div>
                            {submitAttempted && validationError ? (
                                <div className="text-[12px] text-destructive" role="alert" aria-live="assertive">
                                    {validationError}
                                </div>
                            ) : null}
                            {submitError ? (
                                <div className="text-[12px] text-destructive" role="alert" aria-live="assertive">
                                    {submitError}
                                </div>
                            ) : null}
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
                                {submitting ? "Adding..." : "Add Token"}
                            </Button>
                        </div>
                    </CardFooter>
                </Card>
            </DialogContent>
        </Dialog>
    )
}
