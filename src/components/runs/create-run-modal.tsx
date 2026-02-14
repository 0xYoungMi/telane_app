"use client"

import React, { useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { createRun, listSupportedTokens, SupportedToken, PayrollRunPurpose } from "@/lib/api/runs"
import { useOrgStore } from "@/stores/use-org-store"
import { useConnection } from "wagmi"
import { useBillingStore } from "@/stores/use-billing-store"
import { createPublicClient, http, isAddress, type Address } from "viem"
import { tempoModerato } from "viem/chains"

interface CreateRunModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    onSuccess?: () => void
}

export function CreateRunModal({ open, onOpenChange, onSuccess }: CreateRunModalProps) {
    const { currentOrgId } = useOrgStore()
    const { chainId } = useConnection()
    const { billingSnapshot } = useBillingStore()

    const [creating, setCreating] = useState(false)
    const [supportedTokens, setSupportedTokens] = useState<SupportedToken[]>([])
    const [selectedTokenKey, setSelectedTokenKey] = useState('')
    const [selectedPurpose, setSelectedPurpose] = useState<PayrollRunPurpose>(PayrollRunPurpose.SALARY)
    const [periodInput, setPeriodInput] = useState('')
    const [tokenMode, setTokenMode] = useState<'preset' | 'custom'>('preset')
    const [customTokenAddress, setCustomTokenAddress] = useState('')
    const [customTokenStatus, setCustomTokenStatus] = useState<'idle' | 'validating' | 'valid' | 'invalid'>('idle')
    const [customTokenError, setCustomTokenError] = useState<string | null>(null)
    const [customTokenMeta, setCustomTokenMeta] = useState<SupportedToken | null>(null)

    // Load supported tokens when dialog is open
    useEffect(() => {
        if (open && currentOrgId) {
            listSupportedTokens(currentOrgId).then(setSupportedTokens).catch(console.error)
        }
    }, [open, currentOrgId])

    const resolvedChainId = chainId ?? 42431
    const canUseCustomToken = billingSnapshot?.capabilities?.['asset:custom_token'] ?? false
    const availableTokens = supportedTokens.filter(
        (token) => token.chainId === resolvedChainId && (canUseCustomToken || token.isSystem)
    )
    const publicClient = useMemo(
        () => createPublicClient({ chain: tempoModerato, transport: http() }),
        [],
    )

    const ERC20_METADATA_ABI = [
        {
            type: 'function',
            name: 'symbol',
            stateMutability: 'view',
            inputs: [],
            outputs: [{ type: 'string' }],
        },
        {
            type: 'function',
            name: 'decimals',
            stateMutability: 'view',
            inputs: [],
            outputs: [{ type: 'uint8' }],
        },
        {
            type: 'function',
            name: 'name',
            stateMutability: 'view',
            inputs: [],
            outputs: [{ type: 'string' }],
        },
    ] as const

    const formatPurposeLabel = (purpose: PayrollRunPurpose) =>
        purpose
            .split('_')
            .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
            .join(' ')

    const handleCreateRun = async () => {
        if (!currentOrgId) return

        const selectedToken = supportedTokens.find(
            (token) => `${token.chainId}:${token.address}` === selectedTokenKey
        )

        let tokenAddress: string
        if (tokenMode === 'custom') {
            if (!customTokenAddress || customTokenStatus !== 'valid') return
            tokenAddress = customTokenAddress
        } else if (selectedToken) {
            tokenAddress = selectedToken.address
        } else {
            return
        }

        setCreating(true)
        try {
            await createRun({
                orgId: currentOrgId,
                period: periodInput,
                purpose: selectedPurpose,
                chainId: resolvedChainId,
                tokenAddress,
            })
            onSuccess?.()
            onOpenChange(false)
            // Reset form
            setPeriodInput('')
            setSelectedTokenKey('')
            setTokenMode('preset')
            setCustomTokenAddress('')
            setCustomTokenStatus('idle')
            setCustomTokenError(null)
            setCustomTokenMeta(null)
        } catch (error) {
            console.error('Failed to create run:', error)
        } finally {
            setCreating(false)
        }
    }

    useEffect(() => {
        if (tokenMode !== 'custom' || !customTokenAddress.trim()) {
            setCustomTokenStatus('idle')
            setCustomTokenError(null)
            setCustomTokenMeta(null)
            return
        }

        const handle = window.setTimeout(async () => {
            setCustomTokenStatus('validating')
            setCustomTokenError(null)
            try {
                if (!isAddress(customTokenAddress)) {
                    setCustomTokenStatus('invalid')
                    setCustomTokenError('Invalid contract address')
                    return
                }

                const address = customTokenAddress as Address
                const [symbol, decimals, name] = await Promise.all([
                    publicClient.readContract({
                        address,
                        abi: ERC20_METADATA_ABI,
                        functionName: 'symbol',
                    }),
                    publicClient.readContract({
                        address,
                        abi: ERC20_METADATA_ABI,
                        functionName: 'decimals',
                    }),
                    publicClient.readContract({
                        address,
                        abi: ERC20_METADATA_ABI,
                        functionName: 'name',
                    }),
                ])

                setCustomTokenMeta({
                    id: `${resolvedChainId}:${address}`,
                    chainId: resolvedChainId,
                    address,
                    symbol: String(symbol),
                    decimals: Number(decimals),
                    name: String(name),
                    source: 'org',
                    isSystem: false,
                })
                setCustomTokenStatus('valid')
            } catch (err) {
                const message = err instanceof Error ? err.message : 'Invalid token'
                setCustomTokenError(message)
                setCustomTokenStatus('invalid')
            }
        }, 500)

        return () => {
            window.clearTimeout(handle)
        }
    }, [customTokenAddress, resolvedChainId, tokenMode])

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent showCloseButton={false} className="p-0 border-none bg-transparent shadow-none max-w-none w-full">
                <DialogTitle className="sr-only">Create Run</DialogTitle>
                <DialogDescription className="sr-only">
                    Configure period, purpose, token and create a new payroll run.
                </DialogDescription>
                <Card className="w-full max-w-none tempo-popover shadow-none">
                    <CardHeader className="py-1 px-4">
                        <CardTitle className="tempo-text-card-title">Create Run</CardTitle>
                        <CardDescription className="tempo-text-body">Enter details for the new payroll run</CardDescription>
                    </CardHeader>
                    <CardContent className="pt-4 px-4 tempo-t-border rounded-t-xl">
                        <div>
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
                                                {formatPurposeLabel(purpose)}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="space-y-2">
                                    <Label className="tempo-text-field-label">Token</Label>
                                    <select
                                        className="flex h-10 w-full rounded-md border tempo-border bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                                        value={tokenMode === 'custom' ? '__custom__' : selectedTokenKey}
                                        onChange={(event) => {
                                            const value = event.target.value
                                            if (value === '__custom__') {
                                                setTokenMode('custom')
                                                setSelectedTokenKey('')
                                                return
                                            }
                                            setTokenMode('preset')
                                            setSelectedTokenKey(value)
                                            setCustomTokenAddress('')
                                            setCustomTokenStatus('idle')
                                            setCustomTokenError(null)
                                            setCustomTokenMeta(null)
                                        }}
                                        disabled={creating}
                                    >
                                        <option value="">Select token</option>
                                        {availableTokens.map((token) => (
                                            <option key={`${token.chainId}:${token.address}`} value={`${token.chainId}:${token.address}`}>
                                                {token.symbol}
                                            </option>
                                        ))}
                                        <option value="__custom__" disabled={!canUseCustomToken}>
                                            Custom token {canUseCustomToken ? '' : '(Pro+)'}
                                        </option>
                                    </select>
                                </div>
                                {tokenMode === 'custom' && (
                                    <div className="space-y-3">
                                        <div className="space-y-2">
                                            <Label className="tempo-text-field-label">Token Contract</Label>
                                            <Input
                                                className="h-10 rounded-md border tempo-border bg-background text-sm focus-visible:ring-1 focus-visible:ring-ring"
                                                value={customTokenAddress}
                                                onChange={(event) => setCustomTokenAddress(event.target.value)}
                                                placeholder="0x..."
                                                disabled={creating || !canUseCustomToken}
                                            />
                                        </div>
                                        <div className="space-y-2">
                                            <Label className="tempo-text-field-label">Symbol</Label>
                                            <Input
                                                className="h-10 rounded-md border tempo-border bg-background text-sm"
                                                value={customTokenMeta?.symbol ?? ''}
                                                placeholder="—"
                                                disabled
                                            />
                                        </div>
                                        <div className="space-y-2">
                                            <Label className="tempo-text-field-label">Decimals</Label>
                                            <Input
                                                className="h-10 rounded-md border tempo-border bg-background text-sm"
                                                value={customTokenMeta?.decimals ?? ''}
                                                placeholder="—"
                                                disabled
                                            />
                                        </div>
                                        <div className="text-[11px] tempo-muted">
                                            {customTokenStatus === 'validating' && 'Validating token...'}
                                            {customTokenStatus === 'invalid' && customTokenError}
                                            {customTokenStatus === 'idle' && !canUseCustomToken && 'Upgrade plan to use custom tokens.'}
                                        </div>
                                    </div>
                                )}
                            </div>

                        </div>
                    </CardContent>
                    <CardFooter className="tempo-t-border rounded-t-xl px-4 pt-6 flex items-center justify-end gap-3">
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
                            disabled={
                                creating
                                || !currentOrgId
                                || !periodInput
                                || (tokenMode === 'custom'
                                    ? !customTokenAddress || customTokenStatus !== 'valid'
                                    : !selectedTokenKey)
                            }
                            className="h-9 px-4 tempo-btn-primary tempo-text-action"
                        >
                            {creating ? 'Creating...' : 'Create Run'}
                        </Button>
                    </CardFooter>
                </Card>
            </DialogContent>
        </Dialog>
    )
}
