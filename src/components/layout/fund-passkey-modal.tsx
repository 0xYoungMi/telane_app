"use client"

import { QRCodeSVG } from "qrcode.react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { CopyButton } from "@/components/common/copy-button"
import type { SupportedToken } from "@/lib/api/runs"

interface FundPasskeyModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    address?: string
    supportedTokens: SupportedToken[]
}

export function FundPasskeyModal({ open, onOpenChange, address, supportedTokens }: FundPasskeyModalProps) {
    const systemTokens = supportedTokens.filter((token) => token.isSystem)
    const tokenSymbols = systemTokens.map((token) => token.symbol)

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent showCloseButton={false} className="p-0 border-none bg-transparent shadow-none max-w-none w-full">
                <DialogTitle className="sr-only">Deposit</DialogTitle>
                <DialogDescription className="sr-only">
                    Show passkey address and QR code for funding.
                </DialogDescription>
                <Card className="w-full max-w-none tempo-popover shadow-none gap-0">
                    <CardHeader className="px-6 pb-5">
                        <CardTitle className="tempo-text-card-title">Deposit</CardTitle>
                        <CardDescription className="tempo-text-body">
                            Send assets to this passkey address to enable execution.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="px-6 pb-0 tempo-t-border rounded-t-xl">
                        <div className="pt-6 pb-6 space-y-4">
                            <div className="flex justify-center">
                                <div className="p-3 tempo-border rounded-md bg-background">
                                    <QRCodeSVG
                                        value={address || ""}
                                        size={168}
                                        level="M"
                                        bgColor="transparent"
                                        fgColor="currentColor"
                                    />
                                </div>
                            </div>

                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <span className="tempo-text-field-label">Address</span>
                                    <CopyButton value={address || ""} disabled={!address} />
                                </div>
                                <div className="text-[12px] tempo-numeric text-foreground/85 break-all leading-snug">
                                    {address || "-"}
                                </div>
                            </div>

                            <div className="tempo-divider-dashed -mx-6" />

                            <div className="space-y-1">
                                <div className="tempo-text-field-label">Supported Tokens</div>
                                <div className="text-[12px] tempo-mono tempo-muted leading-relaxed">
                                    Currently only system supported tokens are accepted.
                                </div>
                                <div className="text-[12px] tempo-mono leading-relaxed">
                                    {tokenSymbols.length > 0 ? (
                                        <>
                                            {tokenSymbols.map((symbol, index) => (
                                                <span key={symbol}>
                                                    <span className="font-semibold text-foreground/90">{symbol}</span>
                                                    {index < tokenSymbols.length - 1 ? ", " : ""}
                                                </span>
                                            ))}
                                            .
                                        </>
                                    ) : (
                                        <span className="font-semibold text-foreground/90">System supported tokens</span>
                                    )}
                                </div>
                            </div>
                        </div>
                    </CardContent>
                    <CardFooter className="tempo-t-border rounded-t-xl px-6 pt-6">
                        <div className="flex justify-end w-full">
                            <Button
                                variant="ghost"
                                onClick={() => onOpenChange(false)}
                                className="h-8 px-3 tempo-text-action hover:bg-muted/50 cursor-pointer"
                            >
                                Close
                            </Button>
                        </div>
                    </CardFooter>
                </Card>
            </DialogContent>
        </Dialog>
    )
}
