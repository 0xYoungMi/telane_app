"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { injected, useChainId, useConnect, useConnection, useConnectors, useSignMessage } from "wagmi"
import { useConnectModal } from "@rainbow-me/rainbowkit"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Loader2, CheckCircle2, XCircle } from "lucide-react"
import { useWalletBindStore } from "@/stores/use-wallet-bind-store"
import { generateWalletSiweChallenge, verifyWalletSiweAndBind } from "@/lib/api/org"
import { SiweMessage } from "siwe"

type BindStatus = "idle" | "binding" | "success" | "error"

export function BindWalletModal() {
    const { isBindModalOpen, targetOrgId, closeBindModal } = useWalletBindStore()

    const connect = useConnect()
    const connectors = useConnectors()

    // useEffect(() => {
    //     connect.mutate({
    //         connector: connectors.find((connector) => connector.id === "injected")!,
    //     })
    // }, [connect, connectors])

    const { address, isConnected } = useConnection()
    const chainId = useChainId()
    const { mutateAsync } = useSignMessage()
    const { openConnectModal, connectModalOpen } = useConnectModal()

    const [bindStatus, setBindStatus] = useState<BindStatus>("idle")
    const [bindError, setBindError] = useState<string | null>(null)
    const [pendingBind, setPendingBind] = useState(false)

    const canBind = Boolean(targetOrgId)




    const resetState = useCallback(() => {
        setBindStatus("idle")
        setBindError(null)
        setPendingBind(false)
    }, [])

    useEffect(() => {
        if (!isBindModalOpen) {
            resetState()
        }
    }, [isBindModalOpen, resetState])

    const runBindFlow = useCallback(async () => {
        if (!targetOrgId || !address) return

        setBindStatus("binding")
        setBindError(null)
        try {
            const challenge = await generateWalletSiweChallenge(targetOrgId, address, chainId)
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
            await verifyWalletSiweAndBind(targetOrgId, preparedMessage, signature)
            if (typeof window !== "undefined") {
                window.dispatchEvent(
                    new CustomEvent("walletBound", {
                        detail: { orgId: targetOrgId }
                    })
                )
            }
            setBindStatus("success")
        } catch (error) {
            console.error("Failed to bind wallet:", error)
            setBindStatus("error")
            setBindError("Binding failed. Please try again.")
        } finally {
            setPendingBind(false)
        }
    }, [address, chainId, mutateAsync, targetOrgId])

    const handleBindClick = useCallback(() => {
        if (!canBind) return

        if (!isConnected) {
            setPendingBind(true)
            setBindStatus("binding")
            openConnectModal?.()
            return
        }

        runBindFlow()
    }, [canBind, isConnected, openConnectModal, runBindFlow])

    useEffect(() => {
        if (!pendingBind) return

        if (isConnected) {
            runBindFlow()
            return
        }

        if (connectModalOpen === false) {
            setPendingBind(false)
            setBindStatus("error")
            setBindError("Connection request was rejected.")
        }
    }, [pendingBind, isConnected, connectModalOpen, runBindFlow])

    const statusBody = useMemo(() => {
        if (bindStatus === "success") {
            return {
                title: "Wallet bound",
                description: "Your wallet is now linked to this organization.",
                icon: <CheckCircle2 className="h-6 w-6 text-emerald-500" />,
            }
        }

        if (bindStatus === "error") {
            return {
                title: "Binding failed",
                description: bindError || "Please try again.",
                icon: <XCircle className="h-6 w-6 text-destructive" />,
            }
        }

        return {
            title: "Bind Wallet",
            description: "This wallet will be used to sign payroll executions",
            icon: null,
        }
    }, [bindStatus, bindError])

    return (
        <Dialog open={isBindModalOpen} onOpenChange={(open) => (!open ? closeBindModal() : undefined)}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        {statusBody.icon}
                        {statusBody.title}
                    </DialogTitle>
                    <DialogDescription>{statusBody.description}</DialogDescription>
                </DialogHeader>

                {bindStatus === "binding" && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Binding wallet…
                    </div>
                )}

                <DialogFooter className="gap-2 sm:gap-0">
                    {bindStatus === "idle" && (
                        <>
                            <Button variant="outline" onClick={closeBindModal}>
                                Bind Later
                            </Button>
                            <Button onClick={handleBindClick} disabled={!canBind}>
                                Bind Wallet
                            </Button>
                        </>
                    )}
                    {bindStatus === "error" && (
                        <>
                            <Button variant="outline" onClick={closeBindModal}>
                                Close
                            </Button>
                            <Button onClick={handleBindClick}>
                                Retry Bind
                            </Button>
                        </>
                    )}
                    {bindStatus === "success" && (
                        <Button onClick={closeBindModal}>Close</Button>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
