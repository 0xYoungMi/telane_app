"use client"

import { ExternalLink } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { CopyButton } from "@/components/common/copy-button"
import type { RunTransactionSnapshot } from "@/lib/api/runs"

interface TxSequenceDetailsModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    snapshots?: RunTransactionSnapshot[] | null
}

const EXPLORER_BASE_URL = process.env.NEXT_PUBLIC_TEMPO_EXPLORER_BASE_URL || "https://explore.tempo.xyz"

function formatTxHashShort(hash: string) {
    if (hash.length <= 24) return hash
    return `${hash.slice(0, 14)}...${hash.slice(-10)}`
}

function getChainStatusClass(status: string) {
    if (status === "confirmed") return "tempo-status-success"
    if (status === "failed") return "tempo-status-error"
    if (status === "submitted") return "text-foreground/85"
    return "tempo-muted"
}

export function TxSequenceDetailsModal({ open, onOpenChange, snapshots }: TxSequenceDetailsModalProps) {
    const sortedSnapshots = [...(snapshots ?? [])].sort((a, b) => a.txSequence - b.txSequence)

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent showCloseButton={false} className="p-0 border-none bg-transparent shadow-none max-w-none w-full">
                <DialogTitle className="sr-only">Tx Sequence Details</DialogTitle>
                <DialogDescription className="sr-only">
                    View tx sequence, hash, and status details for this run.
                </DialogDescription>
                <Card className="w-full max-w-none tempo-popover shadow-none gap-0">
                    <CardHeader className="px-6 pb-5">
                        <CardTitle className="tempo-text-card-title">Tx Sequence Details</CardTitle>
                        <CardDescription className="tempo-text-body">
                            Sequence-level transaction status and hash references.
                        </CardDescription>
                        <div className="text-[11px] tempo-muted mt-1">
                            Sequence IDs may be non-contiguous because item edits (such as deletions) can change sequence assignment.
                        </div>
                    </CardHeader>
                    <CardContent className="px-6 pb-0 tempo-t-border rounded-t-xl">
                        <div className="pt-1 pb-1">
                            {sortedSnapshots.length === 0 ? (
                                <div className="text-[12px] tempo-muted">No transaction snapshots yet.</div>
                            ) : (
                                <div className="-mx-6 max-h-[360px] overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                                    {sortedSnapshots.map((snapshot) => {
                                        const hasHash = Boolean(snapshot.txHash)
                                        const txUrl = hasHash ? `${EXPLORER_BASE_URL}/tx/${snapshot.txHash}` : ""
                                        const chainStatus = snapshot.status || "pending"
                                        return (
                                            <div key={snapshot.txSequence} className="px-6 py-3 tempo-divider-dashed last:border-b-0">
                                                <div className="grid grid-cols-[84px_1fr_112px] items-center gap-x-3">
                                                    <div className="text-[12px] tempo-mono text-foreground/90 shrink-0">
                                                        Seq {snapshot.txSequence}
                                                    </div>
                                                    <div className="flex items-center gap-2 min-w-0">
                                                        {hasHash ? (
                                                            <>
                                                                <a
                                                                    href={txUrl}
                                                                    target="_blank"
                                                                    rel="noreferrer"
                                                                    className="text-[12px] tempo-mono text-foreground/85 hover:tempo-blue inline-flex items-center gap-1 min-w-0"
                                                                    title={snapshot.txHash || ""}
                                                                >
                                                                    <span className="truncate">{formatTxHashShort(snapshot.txHash as string)}</span>
                                                                    <ExternalLink className="h-3 w-3 shrink-0" />
                                                                </a>
                                                                <CopyButton
                                                                    value={snapshot.txHash || ""}
                                                                    title="Copy transaction hash"
                                                                    ariaLabel="Copy transaction hash"
                                                                />
                                                            </>
                                                        ) : (
                                                            <span className="text-[12px] tempo-mono tempo-muted">-</span>
                                                        )}
                                                    </div>
                                                    <div className={`text-[11px] tempo-mono uppercase tracking-wide text-right ${getChainStatusClass(chainStatus)}`}>
                                                        {chainStatus}
                                                    </div>
                                                </div>
                                            </div>
                                        )
                                    })}
                                </div>
                            )}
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
