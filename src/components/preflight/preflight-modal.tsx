"use client"

import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { CheckIcon, Loader2 } from "lucide-react"
import { useExecutionPreflight } from "@/hooks/preflight/use-execution-preflight"
import { useConnection } from "wagmi"
import { useSignMessage } from "wagmi"
import { generateWalletSiweChallenge, verifyWalletSiweAndBind } from "@/lib/api/org"
import { SiweMessage } from "siwe"
import { useState } from "react"
import { useOrgStore } from "@/stores/use-org-store"

interface PreflightModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    onContinue?: () => void
}

export function PreflightModal({ open, onOpenChange, onContinue }: PreflightModalProps) {
    const { loading, checked, wallet, passkey, refetch } = useExecutionPreflight()
    const { address, chainId } = useConnection()
    const { mutateAsync } = useSignMessage()
    const { currentOrgId } = useOrgStore()
    const [isBinding, setIsBinding] = useState(false)

    // Calculate step statuses upfront
    const walletStatus = !checked || loading ? 'active' :
        wallet.satisfied === true ? 'completed' : 'pending'

    const passkeyStatus = passkey.required ? (
        !checked || loading ? 'pending' :
            wallet.satisfied !== true ? 'pending' :
                passkey.satisfied === true ? 'completed' : 'active'
    ) : null

    const handleBindWallet = async () => {
        if (!address || !chainId || !currentOrgId) return

        setIsBinding(true)
        try {
            const challenge = await generateWalletSiweChallenge(currentOrgId, address, chainId)
            const siwe = new SiweMessage({
                domain: challenge.domain,
                address,
                statement: challenge.statement,
                uri: challenge.uri,
                chainId,
                nonce: challenge.nonce,
                version: "1"
            })
            const preparedMessage = siwe.prepareMessage()
            const signature = await mutateAsync({ message: preparedMessage })
            await verifyWalletSiweAndBind(currentOrgId, preparedMessage, signature)

            // Refresh preflight status
            await refetch()
        } catch (error) {
            console.error("Failed to bind wallet:", error)
        } finally {
            setIsBinding(false)
        }
    }

    const preflightSteps = [
        {
            key: 'wallet' as const,
            title: 'Wallet binding',
            description:
                isBinding
                    ? 'Binding wallet'
                    : !checked || loading
                        ? 'Checking wallet binding'
                        : wallet.satisfied === true
                            ? 'Wallet is bound'
                            : 'Wallet not bound',
            status: walletStatus,
            showBindButton: walletStatus === 'pending'
        },
        ...(passkey.required ? [{
            key: 'passkey' as const,
            title: 'Passkey',
            description: !checked || loading
                ? 'Checking passkey'
                : passkey.satisfied === true
                    ? 'Passkey ready'
                    : 'Passkey not configured',
            status: passkeyStatus!
        }] : [])
    ]

    const isContinueDisabled = !checked || loading || wallet.satisfied !== true || (passkey.required && passkey.satisfied !== true)

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Preflight Check</DialogTitle>
                </DialogHeader>

                <div className="space-y-4">
                    {preflightSteps.map((step, index) => {
                        const status = step.status
                        const isActive = status === 'active'
                        const isCompleted = status === 'completed'
                        const textTone = isActive
                            ? "text-primary"
                            : isCompleted
                                ? "text-foreground"
                                : "text-muted-foreground"

                        return (
                            <div key={step.key} className="flex gap-4">
                                <div className="flex flex-col items-center">
                                    <div
                                        className={`flex h-8 w-8 items-center justify-center rounded-full border ${isActive
                                            ? "border-primary text-primary"
                                            : isCompleted
                                                ? "border-primary text-primary"
                                                : "border-muted text-muted-foreground"
                                            }`}
                                    >
                                        {isActive && <Loader2 className="h-4 w-4 animate-spin" />}
                                        {isCompleted && <CheckIcon className="h-4 w-4" />}
                                        {!isActive && !isCompleted && (
                                            <span className="text-sm font-semibold">{index + 1}</span>
                                        )}
                                    </div>
                                    {index < preflightSteps.length - 1 && (
                                        <div className="mt-2 h-10 w-px bg-border" />
                                    )}
                                </div>
                                <div className="flex-1 space-y-1">
                                    <div className="flex items-center gap-2">
                                        <div className={`text-sm font-semibold ${textTone}`}>
                                            {step.title}
                                        </div>
                                        {isActive && (
                                            <span className="text-xs text-primary animate-pulse">
                                                Checking...
                                            </span>
                                        )}
                                    </div>
                                    <div className={`text-sm ${textTone}`}>
                                        {step.description}
                                    </div>
                                    {step.key === 'wallet' && step.showBindButton && (
                                        <div className="pt-2">
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                onClick={handleBindWallet}
                                                disabled={isBinding}
                                            >
                                                {isBinding ? 'Binding...' : 'Bind wallet'}
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )
                    })}
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button disabled={isContinueDisabled} onClick={onContinue}>
                        Continue
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
