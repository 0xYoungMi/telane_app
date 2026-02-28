"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from "@/components/ui/dialog"
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Input } from "@/components/ui/input"
import { XIcon, Loader2, ChevronRight, ChevronDown } from "lucide-react"
import { Address, Hex, createWalletClient, http } from "viem"
import { tempoModerato } from "viem/chains"
import { Account, Transaction, WebCryptoP256 } from "viem/tempo"
import { useConnection, useSendTransactionSync } from "wagmi"
import { executeRun, Item, PayrollRunStatus, submitTx } from "@/lib/api/runs"
import { buildTransferWithMemoCall } from "@/lib/chain/tempo"
import { getLatestAccessKeyByAccountAddress } from "@/lib/access-key-storage"

enum ExecutionStepStatus {
    active = 'active',
    success = 'success',
    failed = 'failed',
    pending = 'pending'
}

enum ExecuteWizardPhase {
    Config = 'config',
    Executing = 'executing',
}

enum ExecutionStepKeys {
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
    runWalletAddress: Address
    runTokenAddress: Address
    runFeeTokenAddress: Address
    useScheduledTx: boolean
    onUseScheduledTxChange: (checked: boolean) => void
    canUseScheduledTxCapability: boolean
    scheduledValidAfterInput: string
    onScheduledValidAfterInputChange: (value: string) => void
    scheduledValidBeforeInput: string
    onScheduledValidBeforeInputChange: (value: string) => void
    scheduledWindowError: string | null
    localTimezoneLabel: string
    useConcurrentTx: boolean
    onUseConcurrentTxChange: (checked: boolean) => void
    canUseConcurrentTxCapability: boolean
    useAccessKey: boolean
    onUseAccessKeyChange: (checked: boolean) => void
    canToggleUseAccessKey: boolean
    isAccessKeyLoading: boolean
    useCustomFeeToken: boolean
    onUseCustomFeeTokenChange: (checked: boolean) => void
    canUseCustomFeeTokenCapability: boolean
    canToggleExecutionOptionsByRole: boolean
    scheduled?: boolean
    validAfter?: number
    validBefore?: number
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
    runFeeTokenAddress,
    useScheduledTx,
    onUseScheduledTxChange,
    canUseScheduledTxCapability,
    scheduledValidAfterInput,
    onScheduledValidAfterInputChange,
    scheduledValidBeforeInput,
    onScheduledValidBeforeInputChange,
    scheduledWindowError,
    localTimezoneLabel,
    useConcurrentTx,
    onUseConcurrentTxChange,
    canUseConcurrentTxCapability,
    useAccessKey,
    onUseAccessKeyChange,
    canToggleUseAccessKey,
    isAccessKeyLoading,
    useCustomFeeToken,
    onUseCustomFeeTokenChange,
    canUseCustomFeeTokenCapability,
    canToggleExecutionOptionsByRole,
    scheduled = false,
    validAfter,
    validBefore,
    items,
    refreshRun,
}: ExecuteWizardModalProps) {
    const connection = useConnection()
    const { address } = connection
    const sendTransactionSync = useSendTransactionSync()

    const [executingRunStatus, setExecutingRunStatus] = useState(ExecutionStepStatus.pending)
    const [executingTransactionStatus, setExecutingTransactionStatus] = useState(ExecutionStepStatus.pending)
    const [submittingTxHashStatus, setSubmittingTxHashStatus] = useState(ExecutionStepStatus.pending)
    const [phase, setPhase] = useState<ExecuteWizardPhase>(
        wizardMode === 'fresh' ? ExecuteWizardPhase.Config : ExecuteWizardPhase.Executing,
    )
    const [isOptionsExpanded, setIsOptionsExpanded] = useState(
        wizardMode === 'fresh' ? true : false,
    )
    const [executingRunFailureReason, setExecutingRunFailureReason] = useState<'wallet_mismatch' | null>(null)
    const [executeRunErrorMessage, setExecuteRunErrorMessage] = useState<string | null>(null)
    const submittedTxHashRef = useRef<string | null>(null)
    const hasBroadcastedTxRef = useRef(false)
    const enteredExecutingTransactionRef = useRef(false)
    const pauseFlagInitializedRef = useRef(false)
    const successCountdownRef = useRef(3)
    const [isPaused, setIsPaused] = useState(false)
    const successIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
    const [showSendConfirm, setShowSendConfirm] = useState(false)
    const hasInitializedFreshRef = useRef(false)
    const [isRefreshing, setIsRefreshing] = useState(false)

    const allSuccess = [
        executingRunStatus,
        executingTransactionStatus,
        submittingTxHashStatus,
    ].every((status) => status === ExecutionStepStatus.success)

    const shouldShowRefreshStatus = isPaused
        && executingTransactionStatus === ExecutionStepStatus.pending

    const getStepStatus = useCallback((key: ExecutionStepKeys) => {
        switch (key) {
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
    ])

    const canCloseModal = useMemo(() => {
        const isAnyStepActive = [
            executingRunStatus,
            executingTransactionStatus,
            submittingTxHashStatus,
        ].includes(ExecutionStepStatus.active)

        return !isAnyStepActive && !isRefreshing
    }, [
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

            const txPayload: {
                calls: ReturnType<typeof buildTransferWithMemoCall>[]
                feeToken: Address
                validAfter?: number
                validBefore?: number
            } = { calls, feeToken: runFeeTokenAddress as Address }

            if (scheduled && typeof validAfter === "number") {
                txPayload.validAfter = validAfter
            }
            if (scheduled && typeof validBefore === "number") {
                txPayload.validBefore = validBefore
            }

            console.log('txPayload(before sign):', txPayload)
            if (!address) {
                throw new Error('wallet address not available')
            }

            if (useAccessKey) {
                const accessKeyRecord = await getLatestAccessKeyByAccountAddress(address)
                if (!accessKeyRecord?.keyPair) {
                    throw new Error('access key not found in IndexedDB')
                }

                console.log('keypair', accessKeyRecord.keyPair)

                const accessKeyAccount = Account.fromWebCryptoP256(
                    accessKeyRecord.keyPair as Awaited<ReturnType<typeof WebCryptoP256.createKeyPair>>,
                    { access: address as Address },
                )

                const accessKeyClient = createWalletClient({
                    account: accessKeyAccount,
                    chain: tempoModerato,
                    transport: http(),
                })

                const signed = await accessKeyClient.signTransaction(txPayload)
                console.log('signed tx:', signed)

                const parsedSigned = Transaction.deserialize(signed)

                console.log('parsed signed tx:', parsedSigned)
            }

            const receipt = await sendTransactionSync.mutateAsync(txPayload)

            console.log('receipt:', receipt)

            await refreshRun()

            submittedTxHashRef.current = receipt.transactionHash
            hasBroadcastedTxRef.current = true

            setExecutingTransactionStatus(ExecutionStepStatus.success)
        } catch (error) {
            console.error('Failed to submit transaction:', error)
            setExecutingTransactionStatus(ExecutionStepStatus.failed)
        }
    }, [address, items, refreshRun, runFeeTokenAddress, runTokenAddress, sendTransactionSync, useAccessKey])

    const handleExecuteRun = useCallback(async () => {
        const normalizedWalletAddress = address?.toLowerCase()
        if (!normalizedWalletAddress) {
            setExecutingRunFailureReason('wallet_mismatch')
            setExecutingRunStatus(ExecutionStepStatus.failed)
            return
        }
        const normalizedRunAddress = runWalletAddress.toLowerCase()
        if (normalizedWalletAddress !== normalizedRunAddress) {
            setExecutingRunFailureReason('wallet_mismatch')
            setExecutingRunStatus(ExecutionStepStatus.failed)
            return
        }

        setExecuteRunErrorMessage(null)
        setExecutingRunFailureReason(null)
        setExecutingRunStatus(ExecutionStepStatus.active)
        try {
            let accessKeyAddress: string | undefined
            if (useAccessKey) {
                const accessKeyRecord = await getLatestAccessKeyByAccountAddress(normalizedWalletAddress)
                if (!accessKeyRecord?.accessKeyAddress) {
                    throw new Error('Access key is not available for the connected wallet')
                }
                accessKeyAddress = accessKeyRecord.accessKeyAddress
            }

            await executeRun(runId, {
                walletAddress: normalizedWalletAddress,
                feeTokenAddress: runFeeTokenAddress,
                scheduled,
                validAfter,
                validBefore,
                concurrent: useConcurrentTx,
                useAccessKey,
                accessKeyAddress,
            })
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
    }, [address, refreshRun, runFeeTokenAddress, runId, runWalletAddress, scheduled, useAccessKey, useConcurrentTx, validAfter, validBefore])

    const handleStartExecution = useCallback(() => {
        setIsOptionsExpanded(false)
        setPhase(ExecuteWizardPhase.Executing)
        setTimeout(() => {
            handleExecuteRun()
        }, 0)
    }, [handleExecuteRun])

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
                setPhase(ExecuteWizardPhase.Executing)
                setExecutingRunStatus(ExecutionStepStatus.success)
            }, 0)
            return
        }
        if (hasInitializedFreshRef.current) {
            return
        }

        hasInitializedFreshRef.current = true
        setTimeout(() => {
            setPhase(ExecuteWizardPhase.Config)
            setIsOptionsExpanded(true)
            setIsPaused(false)
            submittedTxHashRef.current = null
            hasBroadcastedTxRef.current = false
            enteredExecutingTransactionRef.current = false
            pauseFlagInitializedRef.current = true

            setExecutingRunStatus(ExecutionStepStatus.pending)
            setExecutingTransactionStatus(ExecutionStepStatus.pending)
            setSubmittingTxHashStatus(ExecutionStepStatus.pending)
            setShowSendConfirm(false)
            setExecutingRunFailureReason(null)
            successCountdownRef.current = 3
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
            successCountdownRef.current = 3
            successIntervalRef.current = setInterval(() => {
                successCountdownRef.current -= 1
                if (successCountdownRef.current <= 0) {
                    if (successIntervalRef.current) {
                        clearInterval(successIntervalRef.current)
                        successIntervalRef.current = null
                    }
                    void handleSuccessfulClose()
                }
            }, 1000)
        }, 0)

        return () => {
            if (successIntervalRef.current) {
                clearInterval(successIntervalRef.current)
                successIntervalRef.current = null
            }
        }
    }, [allSuccess, handleSuccessfulClose, open])

    const renderExecutionOptions = (readOnly: boolean, showHeader: boolean) => (
        <div>
            {showHeader ? (
                <>
                    <h2 className="text-[13px] font-semibold text-foreground tempo-mono">Execution Options</h2>
                    <div className="mt-2 text-[12px] tempo-muted">
                        Review the execution options below, then start the run.
                    </div>
                </>
            ) : null}
            <div className="mt-4 pt-1 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-4">
                    <div className="text-[11px] tempo-muted uppercase tracking-wider">Scheduled Transactions</div>
                    <Switch
                        checked={useScheduledTx}
                        onCheckedChange={onUseScheduledTxChange}
                        disabled={readOnly || !canToggleExecutionOptionsByRole || !canUseScheduledTxCapability}
                        aria-label="Toggle scheduled transactions"
                    />
                </div>
                {useScheduledTx ? (
                    <div className="mt-1 pt-2">
                        <div className="flex justify-end">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-y-3 md:gap-x-8 w-fit">
                                <div>
                                    <div className="text-[8px] tempo-muted/80 uppercase tracking-[0.14em] tempo-mono">Execute After</div>
                                    <Input
                                        type="datetime-local"
                                        value={scheduledValidAfterInput}
                                        onChange={(event) => onScheduledValidAfterInputChange(event.target.value)}
                                        className="tempo-datetime-compact w-[144px] h-6 mt-1 !text-[11px] md:!text-[11px] tempo-mono shadow-none bg-transparent border-0 rounded-none px-0 focus-visible:ring-0 focus-visible:outline-none"
                                        disabled={readOnly || !canToggleExecutionOptionsByRole || !canUseScheduledTxCapability}
                                    />
                                </div>
                                <div>
                                    <div className="text-[8px] tempo-muted/80 uppercase tracking-[0.14em] tempo-mono">Expire At</div>
                                    <Input
                                        type="datetime-local"
                                        value={scheduledValidBeforeInput}
                                        onChange={(event) => onScheduledValidBeforeInputChange(event.target.value)}
                                        className="tempo-datetime-compact w-[144px] h-6 mt-1 !text-[11px] md:!text-[11px] tempo-mono shadow-none bg-transparent border-0 rounded-none px-0 focus-visible:ring-0 focus-visible:outline-none"
                                        disabled={readOnly || !canToggleExecutionOptionsByRole || !canUseScheduledTxCapability}
                                    />
                                </div>
                            </div>
                        </div>
                        <div className="mt-1 text-right text-[10px] tempo-muted">
                            Local time: {localTimezoneLabel}
                        </div>
                        {scheduledWindowError ? (
                            <div className="mt-1 text-right text-[10px] text-destructive">{scheduledWindowError}</div>
                        ) : null}
                    </div>
                ) : null}
                <div className="flex items-center justify-between gap-4">
                    <div className="text-[11px] tempo-muted uppercase tracking-wider">Concurrent Transactions</div>
                    <Switch
                        checked={useConcurrentTx}
                        onCheckedChange={onUseConcurrentTxChange}
                        disabled={readOnly || !canToggleExecutionOptionsByRole || !canUseConcurrentTxCapability}
                        aria-label="Toggle concurrent transactions"
                    />
                </div>
                <div className="flex items-center justify-between gap-4">
                    <div className="text-[11px] tempo-muted uppercase tracking-wider">Use Access Key</div>
                    <Switch
                        checked={useAccessKey}
                        onCheckedChange={onUseAccessKeyChange}
                        disabled={readOnly || !canToggleUseAccessKey || isAccessKeyLoading}
                        aria-label="Toggle use access key"
                    />
                </div>
                <div className="flex items-center justify-between gap-4">
                    <div className="text-[11px] tempo-muted uppercase tracking-wider">Use Custom Fee Token</div>
                    <Switch
                        checked={useCustomFeeToken}
                        onCheckedChange={onUseCustomFeeTokenChange}
                        disabled={readOnly || !canToggleExecutionOptionsByRole || !canUseCustomFeeTokenCapability}
                        aria-label="Toggle custom fee token"
                    />
                </div>
            </div>
        </div>
    )

    return (
        <Dialog
            open={open}
            onOpenChange={handleDialogOpenChange}
        >
            <DialogContent showCloseButton={false} className="p-0 border-none bg-transparent shadow-none max-w-none w-full">
                <DialogTitle className="sr-only">Execute Run</DialogTitle>
                <DialogDescription className="sr-only">
                    Complete each step to execute the current run.
                </DialogDescription>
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
                            {wizardMode === 'fresh' && phase === ExecuteWizardPhase.Config
                                ? 'Review the execution setup, then start the run.'
                                : 'Complete each step to execute this run.'}
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="px-6 pt-6 tempo-t-border rounded-t-xl">
                        {wizardMode === 'fresh' && phase === ExecuteWizardPhase.Config ? (
                            <div className="space-y-5">
                                {renderExecutionOptions(false, true)}
                            </div>
                        ) : (
                        <div>
                            {wizardMode === 'fresh' ? (
                                <div className="mb-6">
                                    <button
                                        type="button"
                                        onClick={() => setIsOptionsExpanded((prev) => !prev)}
                                        className="flex w-full items-center justify-between text-left cursor-pointer"
                                    >
                                        <div className="text-[13px] font-semibold text-foreground tempo-mono">Execution Options</div>
                                        {isOptionsExpanded ? (
                                            <ChevronDown className="h-4 w-4 text-muted-foreground" />
                                        ) : (
                                            <ChevronRight className="h-4 w-4 text-muted-foreground" />
                                        )}
                                    </button>
                                    {isOptionsExpanded ? (
                                        <div className="mt-4">
                                            {renderExecutionOptions(true, false)}
                                        </div>
                                    ) : null}
                                </div>
                            ) : null}
                            <div className="-mx-6 px-6 pt-6 tempo-t-border rounded-t-xl">
                                {executionSteps.map((step, index) => {
                                    const status = getStepStatus(step.key)
                                    const isActive = status === ExecutionStepStatus.active
                                    const isSuccess = status === ExecutionStepStatus.success
                                    const isFailed = status === ExecutionStepStatus.failed
                                    const resolvedFailedMessage = step.key === ExecutionStepKeys.ExecutingRun
                                        && isFailed
                                        && executingRunFailureReason === 'wallet_mismatch'
                                        ? 'Connected wallet does not match run wallet'
                                        : step.failedMessage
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
                        </div>
                        )}
                    </CardContent>
                    <CardFooter className="tempo-t-border rounded-t-xl px-6 pt-6">
                        <div className="flex flex-row gap-2 w-full justify-end">
                            {wizardMode === 'fresh' && phase === ExecuteWizardPhase.Config && (
                                <Button
                                    onClick={handleStartExecution}
                                    disabled={connection.status !== 'connected' || !address || isRefreshing}
                                    size="sm"
                                    className="tempo-btn-primary cursor-pointer"
                                >
                                    Start
                                </Button>
                            )}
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
