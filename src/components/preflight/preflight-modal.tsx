"use client"

import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { CheckIcon, Loader2 } from "lucide-react"
import { useExecutionPreflight } from "@/hooks/preflight/use-execution-preflight"
import { useConnection, useSignMessage } from 'wagmi'
import { useOrgStore } from '@/stores/use-org-store'
import { generateWalletSiweChallenge, verifyWalletSiweAndBind } from '@/lib/api/org'
import { getRegistrationOptions, registerPasskey } from '@/lib/api/passkey'
import { useConnectModal } from '@rainbow-me/rainbowkit'
import { SiweMessage } from "siwe"
import { useState, useEffect } from "react"
import type {
    AuthenticatorTransportFuture,
    RegistrationResponseJSON,
} from '@simplewebauthn/types'
import { arrayBufferToBase64url, base64urlToArrayBuffer } from "@/lib/helpers"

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
    const { openConnectModal } = useConnectModal()
    const [isBinding, setIsBinding] = useState(false)
    const [isCreatingPasskey, setIsCreatingPasskey] = useState(false)

    // Auto-open connect modal when preflight is checked but wallet not connected
    useEffect(() => {
        if (!open) return
        if (!checked) return
        if (address && chainId) return
        openConnectModal?.()
    }, [open, checked, address, chainId, openConnectModal])

    // UI-only derived state
    const walletConnected = Boolean(address && chainId)

    // Calculate step statuses upfront
    const walletStatus = !checked || loading ? 'active' :
        wallet.satisfied === true ? 'completed' : 'pending'

    const passkeyStatus = passkey.required ? (
        !checked || loading ? 'active' :
            passkey.satisfied === true ? 'completed' : 'pending'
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

    const handleCreatePasskey = async () => {
        if (!currentOrgId) return

        setIsCreatingPasskey(true)
        try {
            // Get registration options from server
            const { options, regToken } = await getRegistrationOptions()

            const publicKey = {
                ...options,
                challenge: base64urlToArrayBuffer(options.challenge),
                user: {
                    ...options.user,
                    id: base64urlToArrayBuffer(options.user.id),
                },
            } as PublicKeyCredentialCreationOptions

            // Create credential using WebAuthn
            const credential = (await navigator.credentials.create({
                publicKey,
            })) as PublicKeyCredential

            const attResp = credential.response as AuthenticatorAttestationResponse

            // Prepare registration response
            const transports = attResp.getTransports
                ? attResp.getTransports().map((transport) => transport as AuthenticatorTransportFuture)
                : undefined

            const response: RegistrationResponseJSON = {
                id: credential.id,
                rawId: arrayBufferToBase64url(credential.rawId),
                response: {
                    clientDataJSON: arrayBufferToBase64url(attResp.clientDataJSON),
                    attestationObject: arrayBufferToBase64url(attResp.attestationObject),
                    transports,
                },
                type: 'public-key',
                clientExtensionResults: credential.getClientExtensionResults() as RegistrationResponseJSON["clientExtensionResults"],
            }

            // Register passkey with server
            await registerPasskey(regToken, response)

            // Refresh preflight status
            await refetch()
        } catch (error) {
            console.error("Failed to create passkey:", error)
        } finally {
            setIsCreatingPasskey(false)
        }
    }

    const preflightSteps = [
        {
            key: 'wallet' as const,
            title: !walletConnected ? 'Connect wallet' : 'Wallet binding',
            description:
                isBinding
                    ? 'Binding wallet'
                    : !checked || loading
                        ? 'Checking wallet binding'
                        : !walletConnected
                            ? 'Wallet not connected'
                            : wallet.satisfied === true
                                ? 'Wallet is bound'
                                : 'Wallet not bound',
            status: walletStatus,
            showBindButton: walletConnected && wallet.satisfied !== true,
            showConnectButton: !walletConnected
        },
        ...(passkey.required ? [{
            key: 'passkey' as const,
            title: 'Passkey',
            description:
                isCreatingPasskey
                    ? 'Creating passkey'
                    : !checked || loading
                        ? 'Checking passkey'
                        : passkey.satisfied === true
                            ? 'Passkey ready'
                            : 'Passkey not configured',
            status: passkeyStatus!,
            showCreateButton: passkeyStatus === 'pending' && walletStatus === 'completed' && checked && !loading
        }] : [])
    ]

    const isContinueDisabled = !checked || loading || wallet.satisfied !== true || (passkey.required && passkey.satisfied !== true)

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Preflight Check</DialogTitle>
                    <DialogDescription className="sr-only">
                        Check wallet and passkey prerequisites before continuing.
                    </DialogDescription>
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
                                    {step.key === 'wallet' && step.showConnectButton && (
                                        <div className="pt-2">
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                onClick={() => openConnectModal?.()}
                                            >
                                                Connect wallet
                                            </Button>
                                        </div>
                                    )}
                                    {step.key === 'passkey' && step.showCreateButton && (
                                        <div className="pt-2">
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                onClick={handleCreatePasskey}
                                                disabled={isCreatingPasskey}
                                            >
                                                {isCreatingPasskey ? 'Creating...' : 'Create passkey'}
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
