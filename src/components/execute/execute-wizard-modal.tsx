"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
    Dialog,
    DialogClose,
    DialogContent,
} from "@/components/ui/dialog"
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { CheckIcon, XIcon, Loader2 } from "lucide-react"
import { Address, Hex } from "viem"
import { useConnection, useConnect, useConnectors, useSendTransactionSync } from "wagmi"
import { executeRun, Item, PayrollRunStatus, submitTx } from "@/lib/api/runs"
import { buildTransferWithMemoCall } from "@/lib/chain/tempo"

enum ExecutionStepStatus {
    active = 'active',
    success = 'success',
    failed = 'failed',
    pending = 'pending'
}

enum ExecutionStepKeys {
    WalletConnect = 'wallet_connect',
    ExecutingRun = 'executing_run',
    ExecutingTransaction = 'executing_transaction',
    SubmittingTransactionHash = 'submitting_transaction_hash',
}

type ExecutionStep = {
    key: ExecutionStepKeys
    title: string
    description: string
    activeMessage: string
    successMessage: string
    failedMessage: string
    pendingMessage: string
}

const executionSteps: ExecutionStep[] = [
    {
        key: ExecutionStepKeys.WalletConnect,
        title: 'Wallet Connect',
        description: 'Connect your wallet to execute the run.',
        activeMessage: 'Connecting wallet...',
        successMessage: 'Wallet connected.',
        failedMessage: 'Failed to connect wallet.',
        pendingMessage: 'Connect wallet'
    },
    {
        key: ExecutionStepKeys.ExecutingRun,
        title: 'Executing Run',
        description: 'Lock the run and start execution.',
        activeMessage: 'Executing run...',
        successMessage: 'Run executed.',
        failedMessage: 'Failed to execute run.',
        pendingMessage: 'Executing run'
    },
    {
        key: ExecutionStepKeys.ExecutingTransaction,
        title: 'Executing Transaction',
        description: 'Signing and submitting the transaction on-chain.',
        activeMessage: 'Executing transaction...',
        successMessage: 'Transaction completed.',
        failedMessage: 'Failed to execute transaction.',
        pendingMessage: 'Executing transaction'
    },
    {
        key: ExecutionStepKeys.SubmittingTransactionHash,
        title: 'Submitting Transaction Hash',
        description: 'Submitting the transaction hash.',
        activeMessage: 'Submitting transaction hash...',
        successMessage: 'Transaction hash submitted.',
        failedMessage: 'Failed to submit transaction hash.',
        pendingMessage: 'Submitting transaction hash'
    }
]

export type ExecuteWizardModalProps = {
    open: boolean
    onOpenChange: (open: boolean) => void
    wizardMode: 'fresh' | 'resume'
    runId: string
    runStatus: PayrollRunStatus
    runWalletAddress?: Address | null
    runTokenAddress: Address
    items: Item[]
    refreshRun: () => Promise<void>
}

export function ExecuteWizardModal({
    open,
    onOpenChange,
    wizardMode,
    runId,
    runStatus,
    runWalletAddress,
    runTokenAddress,
    items,
    refreshRun,
}: ExecuteWizardModalProps) {
    const connection = useConnection()
    const { address } = connection
    const connect = useConnect()
    const connectors = useConnectors()
    const sendTransactionSync = useSendTransactionSync()
    const webAuthnConnector = useMemo(
        () => connectors.find((connector) => connector.id === 'webAuthn'),
        [connectors],
    )

    const [walletConnectStatus, setWalletConnectStatus] = useState(ExecutionStepStatus.pending)
    const [executingRunStatus, setExecutingRunStatus] = useState(ExecutionStepStatus.pending)
    const [executingTransactionStatus, setExecutingTransactionStatus] = useState(ExecutionStepStatus.pending)
    const [submittingTxHashStatus, setSubmittingTxHashStatus] = useState(ExecutionStepStatus.pending)
    const [executingRunFailureReason, setExecutingRunFailureReason] = useState<'wallet_mismatch' | null>(null)
    const [executeRunErrorMessage, setExecuteRunErrorMessage] = useState<string | null>(null)
    const submittedTxHashRef = useRef<string | null>(null)
    const hasBroadcastedTxRef = useRef(false)
    const enteredExecutingTransactionRef = useRef(false)
    const pauseFlagInitializedRef = useRef(false)
    const [isPaused, setIsPaused] = useState(false)
    const successIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
    const [successCountdown, setSuccessCountdown] = useState(3)
    const [showSendConfirm, setShowSendConfirm] = useState(false)
    const hasInitializedFreshRef = useRef(false)
    const [isRefreshing, setIsRefreshing] = useState(false)


    const hasFailed = [
        walletConnectStatus,
        executingRunStatus,
        executingTransactionStatus,
        submittingTxHashStatus,
    ].includes(ExecutionStepStatus.failed)

    const allSuccess = [
        walletConnectStatus,
        executingRunStatus,
        executingTransactionStatus,
        submittingTxHashStatus,
    ].every((status) => status === ExecutionStepStatus.success)

    const shouldShowRefreshStatus = isPaused
        && executingTransactionStatus === ExecutionStepStatus.pending

    const getStepStatus = useCallback((key: ExecutionStepKeys) => {
        switch (key) {
            case ExecutionStepKeys.WalletConnect:
                return walletConnectStatus
            case ExecutionStepKeys.ExecutingRun:
                return executingRunStatus
            case ExecutionStepKeys.ExecutingTransaction:
                return executingTransactionStatus
            case ExecutionStepKeys.SubmittingTransactionHash:
                return submittingTxHashStatus
            default:
                return ExecutionStepStatus.pending
        }
    }, [
        executingRunStatus,
        executingTransactionStatus,
        submittingTxHashStatus,
        walletConnectStatus,
    ])

    const canCloseModal = useMemo(() => {
        const isAnyStepActive = [
            walletConnectStatus,
            executingRunStatus,
            executingTransactionStatus,
            submittingTxHashStatus,
        ].includes(ExecutionStepStatus.active)

        return !isAnyStepActive && !isRefreshing
    }, [
        walletConnectStatus,
        executingRunStatus,
        executingTransactionStatus,
        submittingTxHashStatus,
        isRefreshing
    ])

    const handleDialogOpenChange = useCallback((nextOpen: boolean) => {
        if (nextOpen) {
            onOpenChange(true)
            return
        }
        if (!canCloseModal) {
            return
        }
        onOpenChange(false)
    }, [canCloseModal, onOpenChange])

    const handleSuccessfulClose = useCallback(async () => {
        await refreshRun()
        onOpenChange(false)
    }, [onOpenChange, refreshRun])

    const failedStepMessage = useMemo(() => {
        if (submittingTxHashStatus === ExecutionStepStatus.failed) {
            return 'tx hash submission failed'
        }
        if (executingTransactionStatus === ExecutionStepStatus.failed) {
            return 'transaction execution failed'
        }
        if (executingRunStatus === ExecutionStepStatus.failed) {
            return 'run execution failed'
        }
        if (walletConnectStatus === ExecutionStepStatus.failed) {
            return 'wallet connect failed'
        }
        return 'execution failed'
    }, [
        executingRunStatus,
        executingTransactionStatus,
        submittingTxHashStatus,
        walletConnectStatus,
    ])

    const handleSubmitTxHash = useCallback(async () => {
        const txHash = submittedTxHashRef.current
        if (!txHash) {
            setSubmittingTxHashStatus(ExecutionStepStatus.failed)
            return
        }
        setSubmittingTxHashStatus(ExecutionStepStatus.active)

        try {
            await submitTx(runId, txHash)
            await refreshRun()

            setSubmittingTxHashStatus(ExecutionStepStatus.success)
        } catch (error) {
            console.error('Failed to submit tx hash:', error)
            setSubmittingTxHashStatus(ExecutionStepStatus.failed)
        }
    }, [refreshRun, runId])

    const handleSubmitTransaction = useCallback(async () => {
        submittedTxHashRef.current = null
        setExecutingTransactionStatus(ExecutionStepStatus.active)

        try {
            const calls = items.map((item) => ({
                tokenAddress: runTokenAddress as Address,
                to: item.payeeAddress as Address,
                amount: item.amount!,
                memo: item.memo! as Hex,
            })).map(call => buildTransferWithMemoCall(runTokenAddress as Address, call))

            const receipt = await sendTransactionSync.mutateAsync({ calls })

            console.log('receipt:', receipt)

            await refreshRun()

            submittedTxHashRef.current = receipt.transactionHash
            hasBroadcastedTxRef.current = true

            setExecutingTransactionStatus(ExecutionStepStatus.success)
        } catch (error) {
            console.error('Failed to submit transaction:', error)
            setExecutingTransactionStatus(ExecutionStepStatus.failed)
        }
    }, [items, refreshRun, runTokenAddress, sendTransactionSync])

    const handleExecuteRun = useCallback(async () => {
        const normalizedWalletAddress = address?.toLowerCase()
        if (!normalizedWalletAddress) {
            setExecutingRunFailureReason('wallet_mismatch')
            setExecutingRunStatus(ExecutionStepStatus.failed)
            return
        }
        if (runWalletAddress) {
            const normalizedRunAddress = runWalletAddress.toLowerCase()
            if (normalizedWalletAddress !== normalizedRunAddress) {
                setExecutingRunFailureReason('wallet_mismatch')
                setExecutingRunStatus(ExecutionStepStatus.failed)
                return
            }
        }

        setExecuteRunErrorMessage(null)
        setExecutingRunFailureReason(null)
        setExecutingRunStatus(ExecutionStepStatus.active)
        try {
            await executeRun(runId, { walletAddress: normalizedWalletAddress })
            setExecutingRunStatus(ExecutionStepStatus.success)
            await refreshRun()
        } catch (error) {
            console.error('Failed to execute run:', error)
            const message = (error as { message?: string })?.message
            if (message === 'The run is not in a valid state for this operation') {
                setExecuteRunErrorMessage('Run status changed. Please refresh and try again.')
            }
            setExecutingRunStatus(ExecutionStepStatus.failed)
        }
    }, [address, refreshRun, runId, runWalletAddress])

    const handleConnectWallet = useCallback(async () => {
        if (!webAuthnConnector) {
            setWalletConnectStatus(ExecutionStepStatus.failed)
            return
        }
        if (connect.isPending) return
        setWalletConnectStatus(ExecutionStepStatus.active)
        try {
            await connect.mutateAsync({
                connector: webAuthnConnector,
                capabilities: { selectAccount: true, type: 'sign-in' },
            })
            setWalletConnectStatus(ExecutionStepStatus.success)
        } catch (error) {
            console.error(error)
            setWalletConnectStatus(ExecutionStepStatus.failed)
        }
    }, [connect, webAuthnConnector])

    const handleRetryWalletConnect = useCallback(() => {
        setWalletConnectStatus(ExecutionStepStatus.pending)
    }, [])

    const handleRetryExecuteRun = useCallback(() => {
        setExecutingRunFailureReason(null)
        setExecutingRunStatus(ExecutionStepStatus.pending)
    }, [])

    const handleRetryExecutingTransaction = useCallback(() => {
        enteredExecutingTransactionRef.current = false
        hasBroadcastedTxRef.current = false
        setExecutingTransactionStatus(ExecutionStepStatus.pending)
    }, [])

    const handleRetrySubmittingTxHash = useCallback(() => {
        if (!submittedTxHashRef.current) {
            enteredExecutingTransactionRef.current = false
            hasBroadcastedTxRef.current = false
            setExecutingTransactionStatus(ExecutionStepStatus.pending)
        }
        setSubmittingTxHashStatus(ExecutionStepStatus.pending)
    }, [])

    const handleRefreshStatus = useCallback(async () => {
        setIsRefreshing(true)
        await refreshRun()
        setIsRefreshing(false)
    }, [refreshRun])

    useEffect(() => {
        if (wizardMode === 'resume') return
        if (walletConnectStatus !== ExecutionStepStatus.success) return
        if (executingRunStatus !== ExecutionStepStatus.pending) return
        if (connection.status !== 'connected' || !address) return
        setTimeout(() => {
            handleExecuteRun()
        }, 0)
    }, [wizardMode, address, connection.status, executingRunStatus, handleExecuteRun, walletConnectStatus])

    useEffect(() => {
        if (!open) return
        if (walletConnectStatus !== ExecutionStepStatus.pending) return
        if (connection.status !== 'connected' || !address) return
        setTimeout(() => {
            setWalletConnectStatus(ExecutionStepStatus.success)
        }, 0)
    }, [address, connection.status, open, walletConnectStatus])

    useEffect(() => {
        if (executingRunStatus !== ExecutionStepStatus.success) return
        if (executingTransactionStatus !== ExecutionStepStatus.pending) return
        if (runStatus !== PayrollRunStatus.EXECUTING) return
        if (enteredExecutingTransactionRef.current) return
        if (isPaused) return
        setTimeout(() => {
            enteredExecutingTransactionRef.current = true
            handleSubmitTransaction()
        }, 0)
    }, [executingRunStatus, executingTransactionStatus, handleSubmitTransaction, isPaused, runStatus])

    useEffect(() => {
        if (executingTransactionStatus !== ExecutionStepStatus.success) return
        if (submittingTxHashStatus !== ExecutionStepStatus.pending) return
        setTimeout(() => {
            handleSubmitTxHash()
        }, 0)
    }, [executingTransactionStatus, handleSubmitTxHash, submittingTxHashStatus])

    useEffect(() => {
        if (!open) {
            pauseFlagInitializedRef.current = false
            return
        }
        if (pauseFlagInitializedRef.current) return
        pauseFlagInitializedRef.current = true
        setTimeout(() => {
            setIsPaused(runStatus === PayrollRunStatus.EXECUTING)
        }, 0)
    }, [open, runStatus])

    useEffect(() => {
        if (runStatus !== PayrollRunStatus.SUBMITTED && runStatus !== PayrollRunStatus.SETTLED) {
            return
        }
        setTimeout(() => {
            setExecutingRunFailureReason(null)
            setWalletConnectStatus(ExecutionStepStatus.success)
            setExecutingRunStatus(ExecutionStepStatus.success)
            setExecutingTransactionStatus(ExecutionStepStatus.success)
            setSubmittingTxHashStatus(ExecutionStepStatus.success)
        }, 0)
    }, [runStatus])

    useEffect(() => {
        if (!open) {
            hasInitializedFreshRef.current = false
            return
        }
        if (wizardMode !== 'fresh') {
            setTimeout(() => {
                setExecutingRunStatus(ExecutionStepStatus.success)
            }, 0)
            return
        }
        if (hasInitializedFreshRef.current) {
            return
        }

        hasInitializedFreshRef.current = true
        setTimeout(() => {
            setIsPaused(false)
            submittedTxHashRef.current = null
            hasBroadcastedTxRef.current = false
            enteredExecutingTransactionRef.current = false
            pauseFlagInitializedRef.current = true

            const isConnected = connection.status === 'connected' && !!address
            console.log('isConnected', isConnected)
            setWalletConnectStatus(isConnected ? ExecutionStepStatus.success : ExecutionStepStatus.pending)

            setExecutingRunStatus(ExecutionStepStatus.pending)
            setExecutingTransactionStatus(ExecutionStepStatus.pending)
            setSubmittingTxHashStatus(ExecutionStepStatus.pending)
            setShowSendConfirm(false)
            setExecutingRunFailureReason(null)
            setSuccessCountdown(3)
        }, 0)
    }, [open, wizardMode, address, connection.status])

    useEffect(() => {
        if (!open || !allSuccess) {
            return
        }

        if (successIntervalRef.current) {
            clearInterval(successIntervalRef.current)
        }

        setTimeout(() => {
            setSuccessCountdown(3)
            successIntervalRef.current = setInterval(() => {
                setSuccessCountdown((prev) => {
                    if (prev <= 1) {
                        if (successIntervalRef.current) {
                            clearInterval(successIntervalRef.current)
                            successIntervalRef.current = null
                        }
                        void handleSuccessfulClose()
                        return 0
                    }
                    return prev - 1
                })
            }, 1000)
        }, 0)

        return () => {
            if (successIntervalRef.current) {
                clearInterval(successIntervalRef.current)
                successIntervalRef.current = null
            }
        }
    }, [allSuccess, handleSuccessfulClose, open])

    return (
        <Dialog
            open={open}
            onOpenChange={handleDialogOpenChange}
        >
            <DialogContent showCloseButton={false} className="p-0 border-none bg-transparent shadow-none max-w-none w-full">
                <Card className="w-full max-w-none tempo-popover shadow-none">
                    <DialogClose
                        className="ring-offset-background focus:ring-ring data-[state=open]:bg-accent data-[state=open]:text-muted-foreground absolute top-4 right-4 rounded-xs opacity-70 transition-opacity hover:opacity-100 focus:ring-2 focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 cursor-pointer z-50"
                        disabled={!canCloseModal}
                    >
                        <XIcon />
                        <span className="sr-only">Close</span>
                    </DialogClose>
                    <CardHeader className="px-6">
                        <CardTitle className="tempo-text-card-title">Execute Run</CardTitle>
                        <CardDescription className="tempo-text-body">
                            Complete each step to execute this run.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="px-6 pt-6 tempo-t-border rounded-t-xl">
                        <div>
                            {executionSteps.map((step, index) => {
                                const status = getStepStatus(step.key)
                                const isActive = status === ExecutionStepStatus.active
                                const isSuccess = status === ExecutionStepStatus.success
                                const isFailed = status === ExecutionStepStatus.failed
                                const isPending = status === ExecutionStepStatus.pending
                                const resolvedFailedMessage = step.key === ExecutionStepKeys.ExecutingRun
                                    && isFailed
                                    && executingRunFailureReason === 'wallet_mismatch'
                                    ? 'Connected wallet does not match run wallet'
                                    : step.failedMessage
                                const textTone = isFailed
                                    ? "tempo-status-error"
                                    : isActive
                                        ? "text-[var(--tempo-fg)]"
                                        : isSuccess
                                            ? "text-[var(--tempo-fg)]"
                                            : "tempo-muted"

                                const statusLabel = isFailed
                                    ? "Failed"
                                    : isSuccess
                                        ? "Completed"
                                        : isActive
                                            ? "In progress"
                                            : "Pending"

                                const statusLabelClass = isFailed
                                    ? "tempo-status-error"
                                    : isSuccess
                                        ? "tempo-status-success"
                                        : isActive
                                            ? "text-[var(--tempo-fg)]"
                                            : "tempo-muted"

                                return (
                                    <div key={step.key} className="">
                                        <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                                            <div className="space-y-1">
                                                <div className="text-[13px] font-semibold text-[var(--tempo-fg)]">
                                                    {index + 1}. {step.title}
                                                </div>
                                                <div className="text-[12px] tempo-muted mt-2">
                                                    {step.description}
                                                </div>
                                                {isFailed && (
                                                    <div className="text-[11px] tempo-status-error tempo-mono">
                                                        {resolvedFailedMessage}
                                                    </div>
                                                )}
                                            </div>
                                            <div className={`text-[12px] font-medium whitespace-nowrap ${statusLabelClass}`}>
                                                {statusLabel}
                                                {isActive && <span className="tempo-ellipsis" aria-hidden />}
                                            </div>
                                        </div>
                                        {step.key === ExecutionStepKeys.ExecutingTransaction
                                            && isPaused
                                            && executingTransactionStatus === ExecutionStepStatus.pending && (
                                                <div className="text-[11px] tempo-muted tempo-mono">
                                                    You may refresh to wait for reconciliation, or manually submit the transaction if it has not been sent.
                                                </div>
                                            )}
                                        {step.key === ExecutionStepKeys.WalletConnect && (isPending || isActive) && (
                                            <div className="mt-3 space-y-3">
                                                <Button
                                                    variant="outline"
                                                    onClick={handleConnectWallet}
                                                    disabled={isRefreshing || isActive}
                                                    size="sm"
                                                    className="tempo-btn-secondary cursor-pointer"
                                                >
                                                    {(isRefreshing || isActive) && (
                                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                    )}
                                                    {isActive ? step.activeMessage : step.pendingMessage}
                                                </Button>
                                            </div>
                                        )}
                                        {step.key === ExecutionStepKeys.WalletConnect && isFailed && (
                                            <div className="mt-3 space-y-3">
                                                <Button onClick={handleRetryWalletConnect} disabled={isRefreshing || isActive} size="sm" className="tempo-btn-secondary cursor-pointer">
                                                    {(isRefreshing || isActive) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                                    {isActive ? step.activeMessage : 'Retry'}
                                                </Button>
                                            </div>
                                        )}
                                        {step.key === ExecutionStepKeys.ExecutingRun && isFailed && (
                                            <div className="mt-3 space-y-3">
                                                {executeRunErrorMessage && (
                                                    <div className="mb-2 text-[11px] tempo-status-error tempo-mono">
                                                        {executeRunErrorMessage}
                                                    </div>
                                                )}
                                                <Button onClick={handleRetryExecuteRun} disabled={isRefreshing || isActive} size="sm" className="tempo-btn-secondary cursor-pointer">
                                                    {(isRefreshing || isActive) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                                    {isActive ? step.activeMessage : 'Retry'}
                                                </Button>
                                            </div>
                                        )}
                                        {step.key === ExecutionStepKeys.ExecutingTransaction
                                            && isPaused
                                            && executingTransactionStatus === ExecutionStepStatus.pending && (
                                                <div className="mt-3 space-y-3">
                                                    <div className="flex flex-wrap gap-2">
                                                        {showSendConfirm ? (
                                                            <>
                                                                <Button variant="outline" onClick={() => setShowSendConfirm(false)} disabled={isRefreshing || isActive} size="sm" className="tempo-btn-secondary cursor-pointer">
                                                                    Cancel
                                                                </Button>
                                                                <Button
                                                                    onClick={() => {
                                                                        enteredExecutingTransactionRef.current = true
                                                                        setShowSendConfirm(false)
                                                                        handleSubmitTransaction()
                                                                    }}
                                                                    disabled={isRefreshing || isActive}
                                                                    size="sm"
                                                                    className="tempo-btn-primary cursor-pointer"
                                                                >
                                                                    {isActive && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                                                    {isActive ? step.activeMessage : 'Confirm send'}
                                                                </Button>
                                                            </>
                                                        ) : (
                                                            <Button onClick={() => setShowSendConfirm(true)} disabled={isRefreshing || isActive} size="sm" className="tempo-btn-primary cursor-pointer">
                                                                Send transaction
                                                            </Button>
                                                        )}
                                                    </div>
                                                </div>
                                            )}
                                        {step.key === ExecutionStepKeys.ExecutingTransaction && isFailed && (
                                            <div className="mt-3 space-y-3">
                                                <Button onClick={handleRetryExecutingTransaction} disabled={isRefreshing || isActive} size="sm" className="tempo-btn-secondary cursor-pointer">
                                                    {(isRefreshing || isActive) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                                    {isActive ? step.activeMessage : 'Retry'}
                                                </Button>
                                            </div>
                                        )}
                                        {step.key === ExecutionStepKeys.SubmittingTransactionHash && isFailed && (
                                            <div className="mt-3 space-y-3">
                                                <Button onClick={handleRetrySubmittingTxHash} disabled={isRefreshing || isActive} size="sm" className="tempo-btn-secondary cursor-pointer">
                                                    {(isRefreshing || isActive) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                                    {isActive ? step.activeMessage : 'Retry'}
                                                </Button>
                                            </div>
                                        )}
                                        {index < executionSteps.length - 1 && (
                                            <div className="my-6 -mx-6 tempo-divider-dashed" />
                                        )}
                                    </div>
                                )
                            })}
                        </div>
                    </CardContent>
                    <CardFooter className="tempo-t-border rounded-t-xl px-6 pt-6">
                        <div className="flex flex-row gap-2 w-full justify-end">
                            {shouldShowRefreshStatus && (
                                <Button variant="outline" onClick={handleRefreshStatus} disabled={isRefreshing} size="sm" className="tempo-btn-secondary cursor-pointer">
                                    {isRefreshing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                    {isRefreshing ? 'Refreshing…' : 'Refresh status'}
                                </Button>
                            )}
                            <Button
                                variant="outline"
                                disabled={!canCloseModal}
                                onClick={() => {
                                    if (allSuccess) {
                                        void handleSuccessfulClose()
                                        return
                                    }
                                    onOpenChange(false)
                                }}
                                size="sm"
                                className="tempo-btn-secondary cursor-pointer"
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
