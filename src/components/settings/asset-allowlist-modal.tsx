"use client"

import { useState } from "react"
import { CopyButton } from "@/components/common/copy-button"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

export type AllowlistToken = {
    address: string
    symbol: string
    decimals: number
    enabled: boolean
}

type AssetAllowlistModalProps = {
    open: boolean
    onOpenChange: (open: boolean) => void
    isOwner: boolean
    tokens: AllowlistToken[]
    onRemoveToken: (address: string) => Promise<void> | void
}

export function AssetAllowlistModal({
    open,
    onOpenChange,
    isOwner,
    tokens,
    onRemoveToken,
}: AssetAllowlistModalProps) {
    const [removingToken, setRemovingToken] = useState<string | null>(null)

    const handleRemove = async (address: string) => {
        if (removingToken) return
        setRemovingToken(address)
        try {
            await onRemoveToken(address)
        } finally {
            setRemovingToken(null)
        }
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="p-0 border-none bg-transparent shadow-none !max-w-[calc(100%-2rem)] sm:!max-w-[620px]">
                <DialogTitle className="sr-only">Manage Asset Allowlist</DialogTitle>
                <DialogDescription className="sr-only">Manage organization allowlisted tokens for run creation.</DialogDescription>
                <Card className="w-full max-w-none tempo-popover shadow-none gap-0">
                    <CardHeader className="px-6 pb-4 pr-12">
                        <CardTitle className="text-[13px] tracking-wider tempo-mono uppercase tempo-muted font-normal">
                            Allowed Tokens
                        </CardTitle>
                        <CardDescription className="mt-1 text-[12px] tempo-muted">
                            Manage tokens available when asset allowlist is enabled.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="p-0 tempo-t-border rounded-t-xl max-h-[60vh] overflow-y-auto">
                        <Table className="w-full table-fixed border-separate border-spacing-0 text-sm">
                            <TableHeader className="[&_tr]:border-none">
                                <TableRow className="hover:bg-transparent border-none">
                                    <TableHead className="pl-6 pr-2 py-0 h-10 w-[130px] text-[13px] tempo-mono tempo-muted align-middle">Symbol</TableHead>
                                    <TableHead className="px-2 py-0 h-10 text-[13px] tempo-mono tempo-muted align-middle">Contract</TableHead>
                                    <TableHead className="pl-2 pr-6 py-0 h-10 w-[120px] text-right text-[13px] tempo-mono tempo-muted align-middle">Action</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody className="[&_tr]:border-none">
                                {tokens.map((token, index) => (
                                    <TableRow key={token.address} className="border-none hover:bg-transparent">
                                        <TableCell className={`pl-6 pr-2 py-3 text-[13px] ${index === 0 ? "border-t border-[var(--tempo-border)]" : "border-t border-dashed border-[var(--tempo-border)]"}`}>{token.symbol}</TableCell>
                                        <TableCell className={`px-2 py-3 ${index === 0 ? "border-t border-[var(--tempo-border)]" : "border-t border-dashed border-[var(--tempo-border)]"}`}>
                                            <div className="flex max-w-full min-w-0 items-center gap-2">
                                                <span className="min-w-0 flex-1 font-mono text-[13px] tempo-muted leading-5 break-all">{token.address}</span>
                                                <CopyButton value={token.address} ariaLabel="Copy token contract" title="Copy token contract" />
                                            </div>
                                        </TableCell>
                                        <TableCell className={`pl-2 pr-6 py-3 text-right ${index === 0 ? "border-t border-[var(--tempo-border)]" : "border-t border-dashed border-[var(--tempo-border)]"}`}>
                                            <button
                                                type="button"
                                                onClick={() => handleRemove(token.address)}
                                                disabled={!isOwner || removingToken !== null}
                                                className="h-8 text-[12px] tempo-mono tempo-muted hover:bg-muted/30 hover:text-red-600 cursor-pointer rounded-sm disabled:opacity-50 disabled:cursor-not-allowed"
                                            >
                                                {removingToken === token.address ? "Removing..." : "Remove"}
                                            </button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </CardContent>
                    <CardFooter className="h-14 px-6 border-t border-[var(--tempo-border)] rounded-t-xl flex items-center justify-end gap-2">
                        <Button variant="outline" className="tempo-btn-secondary h-9 px-3 cursor-pointer" onClick={() => onOpenChange(false)}>
                            Close
                        </Button>
                        <Button className="tempo-btn-primary h-9 px-3 cursor-pointer" disabled={!isOwner}>
                            Add Token
                        </Button>
                    </CardFooter>
                </Card>
            </DialogContent>
        </Dialog>
    )
}
