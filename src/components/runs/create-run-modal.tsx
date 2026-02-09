"use client"

import React, { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { createRun, listSupportedTokens, SupportedToken, PayrollRunPurpose } from "@/lib/api/runs"
import { useOrgStore } from "@/stores/use-org-store"
import { useConnection } from "wagmi"
import { chainLabelById } from "@/constants/chains"

interface CreateRunModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    onSuccess?: () => void
}

export function CreateRunModal({ open, onOpenChange, onSuccess }: CreateRunModalProps) {
    const { currentOrgId } = useOrgStore()
    const { chainId } = useConnection()

    const [creating, setCreating] = useState(false)
    const [supportedTokens, setSupportedTokens] = useState<SupportedToken[]>([])
    const [selectedChainId, setSelectedChainId] = useState<number | null>(null)
    const [selectedTokenKey, setSelectedTokenKey] = useState('')
    const [selectedPurpose, setSelectedPurpose] = useState<PayrollRunPurpose>(PayrollRunPurpose.SALARY)
    const [periodInput, setPeriodInput] = useState('')

    // Load supported tokens when dialog is open
    useEffect(() => {
        if (open) {
            listSupportedTokens().then(setSupportedTokens).catch(console.error)
        }
    }, [open])

    useEffect(() => {
        if (chainId) {
            setSelectedChainId(chainId)
        } else if (!selectedChainId && supportedTokens.length > 0) {
            const firstChainId = supportedTokens[0].chainId
            setSelectedChainId(firstChainId)
        }
    }, [chainId, selectedChainId, supportedTokens])

    const handleCreateRun = async () => {
        if (!currentOrgId || !selectedChainId) return

        const selectedToken = supportedTokens.find(
            (token) => `${token.chainId}:${token.address}` === selectedTokenKey
        )

        if (!selectedToken) return

        setCreating(true)
        try {
            await createRun({
                orgId: currentOrgId,
                period: periodInput,
                purpose: selectedPurpose,
                chainId: selectedChainId,
                tokenAddress: selectedToken.address,
            })
            onSuccess?.()
            onOpenChange(false)
            // Reset form
            setPeriodInput('')
            setSelectedTokenKey('')
        } catch (error) {
            console.error('Failed to create run:', error)
        } finally {
            setCreating(false)
        }
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent showCloseButton={false} className="p-0 border-none bg-transparent shadow-none max-w-none w-full">
                <Card className="w-full max-w-none tempo-popover shadow-none">
                    <CardHeader className="py-1 px-4">
                        <CardTitle className="tempo-text-card-title">Create Run</CardTitle>
                        <CardDescription className="tempo-text-body">Enter details for the new payroll run</CardDescription>
                    </CardHeader>
                    <CardContent className="py-4 px-4 tempo-t-border rounded-t-xl">
                        <div className="space-y-6">
                            <div className="space-y-4 pt-2">
                                <div className="space-y-2">
                                    <Label className="tempo-text-field-label">Period</Label>
                                    <Input
                                        className="h-10 rounded-md border tempo-border bg-background text-sm focus-visible:ring-1 focus-visible:ring-ring"
                                        value={periodInput}
                                        onChange={(event) => setPeriodInput(event.target.value)}
                                        placeholder="e.g. 2026-01 (Payroll period)"
                                        disabled={creating}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label className="tempo-text-field-label">Purpose</Label>
                                    <select
                                        className="flex h-10 w-full rounded-md border tempo-border bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                                        value={selectedPurpose}
                                        onChange={(event) => setSelectedPurpose(event.target.value as PayrollRunPurpose)}
                                        disabled={creating}
                                    >
                                        {Object.values(PayrollRunPurpose).map((purpose) => (
                                            <option key={purpose} value={purpose}>
                                                {purpose}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="space-y-2">
                                    <Label className="tempo-text-field-label">Chain</Label>
                                    <select
                                        className="flex h-10 w-full rounded-md border tempo-border bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                                        value={selectedChainId ?? ''}
                                        onChange={(event) => {
                                            const nextChainId = Number(event.target.value)
                                            setSelectedChainId(Number.isNaN(nextChainId) ? null : nextChainId)
                                            setSelectedTokenKey('')
                                        }}
                                        disabled={creating}
                                    >
                                        <option value="">Select chain</option>
                                        {Array.from(new Set(supportedTokens.map((token) => token.chainId))).map((id) => (
                                            <option key={id} value={id}>
                                                {chainLabelById[id] ?? `Chain ${id}`}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="space-y-2">
                                    <Label className="tempo-text-field-label">Token</Label>
                                    <select
                                        className="flex h-10 w-full rounded-md border tempo-border bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                                        value={selectedTokenKey}
                                        onChange={(event) => setSelectedTokenKey(event.target.value)}
                                        disabled={creating}
                                    >
                                        <option value="">Select token</option>
                                        {supportedTokens
                                            .filter((token) => token.chainId === selectedChainId)
                                            .map((token) => (
                                                <option key={`${token.chainId}:${token.address}`} value={`${token.chainId}:${token.address}`}>
                                                    {token.symbol}
                                                </option>
                                            ))}
                                    </select>
                                </div>
                            </div>

                            <div className="flex justify-end gap-3 pt-2">
                                <Button
                                    variant="ghost"
                                    onClick={() => onOpenChange(false)}
                                    disabled={creating}
                                    className="h-9 px-4 tempo-text-action hover:bg-muted/50"
                                >
                                    Cancel
                                </Button>
                                <Button
                                    onClick={handleCreateRun}
                                    disabled={creating || !currentOrgId || !selectedTokenKey || !periodInput.trim()}
                                    className="h-9 px-4 tempo-text-action tempo-btn-primary"
                                >
                                    {creating ? 'Creating...' : 'Create Run'}
                                </Button>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            </DialogContent>
        </Dialog>
    )
}
