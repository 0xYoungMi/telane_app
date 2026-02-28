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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { XIcon, Loader2, ChevronRight, ChevronDown, ChevronsUpDown, Check } from "lucide-react"
import { Address, Hex, createWalletClient, http } from "viem"
import { tempoModerato } from "viem/chains"
import { Account, Transaction, WebCryptoP256 } from "viem/tempo"
import { useConnection, useSendTransactionSync } from "wagmi"
import { executeRun, Item, PayrollRunStatus, submitTx } from "@/lib/api/runs"
import { buildTransferWithMemoCall } from "@/lib/chain/tempo"
import { getLatestAccessKeyByAccountAddress } from "@/lib/access-key-storage"
import { useBillingStore } from "@/stores/use-billing-store"
import { useSupportedTokensStore } from "@/stores/use-supported-tokens-store"

const DEFAULT_PATH_USD = "0x20c0000000000000000000000000000000000000" as Address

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
    runTokenDecimals: number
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
    runTokenDecimals,
    items,
    refreshRun,
}: ExecuteWizardModalProps) {
    const { billingSnapshot } = useBillingStore()
    const { supportedTokens } = useSupportedTokensStore()
    const connection = useConnection()
    const { address } = connection
    const isConnected = connection.status === "connected"
    const sendTransactionSync = useSendTransactionSync()
    const normalizedRunTokenAddress = runTokenAddress.toLowerCase() as Address
    const systemSupportedFeeTokens = useMemo(
        () => supportedTokens.filter((token) => token.isSystem && token.chainId === tempoModerato.id),
        [supportedTokens],
    )
    const isRunTokenSupportedForFee = useMemo(
        () => systemSupportedFeeTokens.some((token) => token.address.toLowerCase() === normalizedRunTokenAddress),
        [normalizedRunTokenAddress, systemSupportedFeeTokens],
    )
    const pathUsdAddress = useMemo(() => {
        const matched = systemSupportedFeeTokens.find(
            (token) => token.symbol === "PathUSD" && token.address,
        )
        return ((matched?.address as Address | undefined) ?? DEFAULT_PATH_USD).toLowerCase() as Address
    }, [systemSupportedFeeTokens])
    const defaultFeeTokenAddress = isRunTokenSupportedForFee
        ? normalizedRunTokenAddress
        : pathUsdAddress
    const canUseScheduledTxCapability = Boolean(billingSnapshot?.capabilities?.["advanced:scheduled_tx"])
    const canUseConcurrentTxCapability = Boolean(billingSnapshot?.capabilities?.["advanced:concurrent_tx"])
    const canUseCustomFeeTokenCapability = Boolean(billingSnapshot?.capabilities?.["advanced:fee_token"])
    const canUseAccessKeyCapability = Boolean(billingSnapshot?.capabilities?.["advanced:access_keys"])
    const [useScheduledTx, setUseScheduledTx] = useState(false)
    const [scheduledValidAfterInput, setScheduledValidAfterInput] = useState("")
    const [scheduledValidBeforeInput, setScheduledValidBeforeInput] = useState("")
    const [useConcurrentTx, setUseConcurrentTx] = useState(false)
    const [useAccessKey, setUseAccessKey] = useState(false)
    const [useCustomFeeToken, setUseCustomFeeToken] = useState(
        defaultFeeTokenAddress.toLowerCase() !== normalizedRunTokenAddress,
    )
    const [selectedCustomFeeTokenAddress, setSelectedCustomFeeTokenAddress] = useState<Address>(pathUsdAddress)
    const [isFeeTokenPopoverOpen, setIsFeeTokenPopoverOpen] = useState(false)
    const [accessKeyExpiresAtInput, setAccessKeyExpiresAtInput] = useState("")
    const [hasStoredAccessKey, setHasStoredAccessKey] = useState(false)
    const [isAccessKeyLoading, setIsAccessKeyLoading] = useState(false)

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
    const canToggleUseAccessKey = canUseAccessKeyCapability && hasStoredAccessKey && isConnected && Boolean(address)
    const nowDateTimeLocalInput = (() => {
        const now = new Date()
        return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
            .toISOString()
            .slice(0, 16)
    })()
    const scheduledWindowError = (() => {
        if (!useScheduledTx) return null
        if (!scheduledValidAfterInput || !scheduledValidBeforeInput) return null
        const startMs = new Date(scheduledValidAfterInput).getTime()
        const endMs = new Date(scheduledValidBeforeInput).getTime()
        const nowMs = Date.now()
        if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return "Invalid schedule time."
        if (startMs <= nowMs) return "Execute after must be later than current time."
        if (endMs <= nowMs) return "Expire at must be later than current time."
        return endMs > startMs ? null : "End time must be later than start time."
    })()
    const localTimezoneLabel = (() => {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "Local"
        const offsetMinutes = -new Date().getTimezoneOffset()
        const sign = offsetMinutes >= 0 ? "+" : "-"
        const abs = Math.abs(offsetMinutes)
        const hh = String(Math.floor(abs / 60)).padStart(2, "0")
        const mm = String(abs % 60).padStart(2, "0")
        return `${tz} (UTC${sign}${hh}:${mm})`
    })()
    const scheduled = useScheduledTx
    const validAfter = useScheduledTx && scheduledValidAfterInput
        ? Math.floor(new Date(scheduledValidAfterInput).getTime() / 1000)
        : undefined
    const validBefore = useScheduledTx && scheduledValidBeforeInput
        ? Math.floor(new Date(scheduledValidBeforeInput).getTime() / 1000)
        : undefined
    const effectiveFeeTokenAddress = useCustomFeeToken
        ? selectedCustomFeeTokenAddress
        : isRunTokenSupportedForFee
            ? normalizedRunTokenAddress
            : pathUsdAddress
    const isScheduleConfigInvalid = useScheduledTx && (
        !scheduledValidAfterInput
        || !scheduledValidBeforeInput
        || Boolean(scheduledWindowError)
    )
    const accessKeyWindowError = (() => {
        if (!useAccessKey) return null
        if (!accessKeyExpiresAtInput) return null
        const accessKeyEndMs = new Date(accessKeyExpiresAtInput).getTime()
        const nowMs = Date.now()
        if (!Number.isFinite(accessKeyEndMs)) {
            return "Invalid access key expiry."
        }
        if (accessKeyEndMs <= nowMs) {
            return "Access key expiry must be later than current time."
        }
        if (!useScheduledTx || !scheduledValidBeforeInput) return null
        const scheduledEndMs = new Date(scheduledValidBeforeInput).getTime()
        if (!Number.isFinite(scheduledEndMs)) {
            return "Invalid access key expiry."
        }
        return accessKeyEndMs >= scheduledEndMs
            ? null
            : "Access key expiry must be at or after the scheduled expiry."
    })()
    const isAccessKeyConfigInvalid = useAccessKey && (
        !accessKeyExpiresAtInput
        || Boolean(accessKeyWindowError)
    )
    const selectedFeeTokenDecimals = useMemo(() => {
        const matched = systemSupportedFeeTokens.find(
            (token) => token.address.toLowerCase() === effectiveFeeTokenAddress.toLowerCase(),
        )
        return matched?.decimals ?? 6
    }, [effectiveFeeTokenAddress, systemSupportedFeeTokens])
    const feeTokenBufferRaw = useMemo(
        () => BigInt(10) ** BigInt(selectedFeeTokenDecimals),
        [selectedFeeTokenDecimals],
    )
    const runTokenAmountRaw = useMemo(
        () => items.reduce((sum, item) => sum + BigInt(item.amount ?? "0"), BigInt(0)),
        [items],
    )
    const isFeeTokenSameAsRunToken = effectiveFeeTokenAddress.toLowerCase() === normalizedRunTokenAddress.toLowerCase()
    const accessKeyTokenAmountRaw = isFeeTokenSameAsRunToken
        ? runTokenAmountRaw + feeTokenBufferRaw
        : runTokenAmountRaw
    const accessKeyFeeTokenAmountRaw = isFeeTokenSameAsRunToken ? null : feeTokenBufferRaw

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
            } = { calls, feeToken: effectiveFeeTokenAddress as Address }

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
    }, [address, effectiveFeeTokenAddress, items, refreshRun, runTokenAddress, sendTransactionSync, useAccessKey])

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
                feeTokenAddress: effectiveFeeTokenAddress,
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
    }, [address, effectiveFeeTokenAddress, refreshRun, runId, runWalletAddress, scheduled, useAccessKey, useConcurrentTx, validAfter, validBefore])

    const handleStartExecution = useCallback(() => {
        if (isScheduleConfigInvalid || isAccessKeyConfigInvalid) {
            return
        }
        setIsOptionsExpanded(false)
        setPhase(ExecuteWizardPhase.Executing)
        setTimeout(() => {
            handleExecuteRun()
        }, 0)
    }, [handleExecuteRun, isAccessKeyConfigInvalid, isScheduleConfigInvalid])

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

    const formatTokenAmountByDecimals = useCallback((value: bigint, decimals: number) => {
        const safeDecimals = Math.max(0, decimals)
        const divisor = BigInt(10) ** BigInt(safeDecimals)
        const whole = value / divisor
        const fraction = value % divisor
        if (fraction === BigInt(0)) {
            return whole.toString()
        }
        const fractionStr = fraction
            .toString()
            .padStart(safeDecimals, "0")
            .replace(/0+$/, "")
        return `${whole.toString()}.${fractionStr}`
    }, [])

    const formatAccessKeyDisplayAmount = useCallback((value: bigint, decimals: number) => {
        const safeDecimals = Math.max(0, decimals)
        if (safeDecimals === 0) {
            return `${value.toString()}.00`
        }

        const divisor = BigInt(10) ** BigInt(safeDecimals)
        const whole = value / divisor
        const fraction = value % divisor
        const fractionStr = fraction.toString().padStart(safeDecimals, "0")
        const twoDigits = fractionStr.slice(0, 2).padEnd(2, "0")

        return `${whole.toString()}.${twoDigits}`
    }, [])

    useEffect(() => {
        if (!address || !isConnected) {
            setHasStoredAccessKey(false)
            setUseAccessKey(false)
            setIsAccessKeyLoading(false)
            return
        }

        let active = true
        setIsAccessKeyLoading(true)
        getLatestAccessKeyByAccountAddress(address)
            .then((record) => {
                if (!active) return
                const hasKey = Boolean(record?.accessKeyAddress)
                setHasStoredAccessKey(hasKey)
                if (!hasKey) {
                    setUseAccessKey(false)
                }
            })
            .catch(() => {
                if (!active) return
                setHasStoredAccessKey(false)
                setUseAccessKey(false)
            })
            .finally(() => {
                if (active) setIsAccessKeyLoading(false)
            })

        return () => {
            active = false
        }
    }, [address, isConnected])

    useEffect(() => {
        if (!canToggleUseAccessKey) {
            setUseAccessKey(false)
        }
    }, [canToggleUseAccessKey])

    useEffect(() => {
        if (!useAccessKey) {
            return
        }
        if (accessKeyExpiresAtInput) {
            return
        }
        const defaultExpireAt = new Date(Date.now() + 30 * 60 * 1000)
        const localValue = new Date(defaultExpireAt.getTime() - defaultExpireAt.getTimezoneOffset() * 60000)
            .toISOString()
            .slice(0, 16)
        setAccessKeyExpiresAtInput(localValue)
    }, [accessKeyExpiresAtInput, useAccessKey])

    useEffect(() => {
        if (!canUseCustomFeeTokenCapability) {
            setUseCustomFeeToken(false)
        }
    }, [canUseCustomFeeTokenCapability])

    useEffect(() => {
        const exists = systemSupportedFeeTokens.some(
            (token) => token.address.toLowerCase() === selectedCustomFeeTokenAddress.toLowerCase(),
        )
        if (!exists) {
            setSelectedCustomFeeTokenAddress(pathUsdAddress)
        }
    }, [pathUsdAddress, selectedCustomFeeTokenAddress, systemSupportedFeeTokens])

    useEffect(() => {
        if (!canUseConcurrentTxCapability) {
            setUseConcurrentTx(false)
        }
    }, [canUseConcurrentTxCapability])

    useEffect(() => {
        if (!canUseScheduledTxCapability) {
            setUseScheduledTx(false)
        }
    }, [canUseScheduledTxCapability])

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
            setUseScheduledTx(false)
            setScheduledValidAfterInput("")
            setScheduledValidBeforeInput("")
            setUseConcurrentTx(false)
            setUseAccessKey(false)
            setAccessKeyExpiresAtInput("")
            setUseCustomFeeToken(defaultFeeTokenAddress.toLowerCase() !== normalizedRunTokenAddress)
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
    }, [defaultFeeTokenAddress, normalizedRunTokenAddress, open, wizardMode])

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
                        onCheckedChange={setUseScheduledTx}
                        disabled={readOnly || !canUseScheduledTxCapability}
                        aria-label="Toggle scheduled transactions"
                    />
                </div>
                {useScheduledTx ? (
                    <div className="flex flex-col items-end gap-1 mb-1">
                        <div className="flex justify-end">
                            <div className="w-[320px] flex flex-col items-end gap-1">
                                <div className="w-[320px] grid grid-cols-[84px_220px] items-center justify-end gap-x-3">
                                    <div className="text-[8px] text-right tempo-muted/80 uppercase tracking-[0.14em] tempo-mono whitespace-nowrap">Execute After</div>
                                    <div className="w-[220px] flex justify-end">
                                        <Input
                                            type="datetime-local"
                                            value={scheduledValidAfterInput}
                                            onChange={(event) => setScheduledValidAfterInput(event.target.value)}
                                            className="tempo-datetime-compact w-[144px] h-6 !text-[11px] md:!text-[11px] tempo-mono shadow-none bg-transparent border-0 rounded-none px-0 text-right focus-visible:ring-0 focus-visible:outline-none"
                                            min={nowDateTimeLocalInput}
                                            disabled={readOnly || !canUseScheduledTxCapability}
                                        />
                                    </div>
                                </div>
                                <div className="w-[320px] grid grid-cols-[84px_220px] items-center justify-end gap-x-3">
                                    <div className="text-[8px] text-right tempo-muted/80 uppercase tracking-[0.14em] tempo-mono whitespace-nowrap">Expire At</div>
                                    <div className="w-[220px] flex justify-end">
                                        <Input
                                            type="datetime-local"
                                            value={scheduledValidBeforeInput}
                                            onChange={(event) => setScheduledValidBeforeInput(event.target.value)}
                                            className="tempo-datetime-compact w-[144px] h-6 !text-[11px] md:!text-[11px] tempo-mono shadow-none bg-transparent border-0 rounded-none px-0 text-right focus-visible:ring-0 focus-visible:outline-none"
                                            min={nowDateTimeLocalInput}
                                            disabled={readOnly || !canUseScheduledTxCapability}
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>
                        <div className="text-right text-[10px] tempo-muted">
                            Local time: {localTimezoneLabel}
                        </div>
                        {scheduledWindowError ? (
                            <div className="text-right text-[10px] text-destructive">{scheduledWindowError}</div>
                        ) : null}
                    </div>
                ) : null}
                <div className="flex items-center justify-between gap-4">
                    <div className="text-[11px] tempo-muted uppercase tracking-wider">Concurrent Transactions</div>
                    <Switch
                        checked={useConcurrentTx}
                        onCheckedChange={setUseConcurrentTx}
                        disabled={readOnly || !canUseConcurrentTxCapability}
                        aria-label="Toggle concurrent transactions"
                    />
                </div>
                <div className="flex items-center justify-between gap-4">
                    <div className="text-[11px] tempo-muted uppercase tracking-wider">Use Access Key</div>
                    <Switch
                        checked={useAccessKey}
                        onCheckedChange={setUseAccessKey}
                        disabled={readOnly || !canToggleUseAccessKey || isAccessKeyLoading}
                        aria-label="Toggle use access key"
                    />
                </div>
                {useAccessKey ? (
                    <div className="flex flex-col items-end gap-1 mb-1">
                        <div className="w-[420px] grid grid-cols-[184px_220px] items-center justify-end gap-x-3">
                            <div className="text-[8px] text-right tempo-muted/80 uppercase tracking-[0.14em] tempo-mono whitespace-nowrap">Expire At</div>
                            <div className="w-[220px] flex justify-end">
                                <Input
                                    type="datetime-local"
                                    value={accessKeyExpiresAtInput}
                                    onChange={(event) => setAccessKeyExpiresAtInput(event.target.value)}
                                    className="tempo-datetime-compact w-[144px] h-6 !text-[11px] md:!text-[11px] tempo-mono shadow-none bg-transparent border-0 rounded-none px-0 text-right focus-visible:ring-0 focus-visible:outline-none"
                                    min={nowDateTimeLocalInput}
                                    disabled={readOnly || !canToggleUseAccessKey}
                                />
                            </div>
                        </div>
                        <div className="w-[420px] grid grid-cols-[184px_220px] items-center justify-end gap-x-3">
                            <div className="text-[8px] text-right tempo-muted/80 uppercase tracking-[0.14em] tempo-mono whitespace-nowrap">Token Amount  Spending Limits</div>
                            <div className="w-[220px] text-[11px] text-foreground tempo-mono whitespace-nowrap text-right">
                                {formatAccessKeyDisplayAmount(accessKeyTokenAmountRaw, runTokenDecimals)}
                                {isFeeTokenSameAsRunToken ? " (includes 1 USD fee)" : ""}
                            </div>
                        </div>
                        {accessKeyFeeTokenAmountRaw !== null ? (
                            <div className="w-[420px] grid grid-cols-[184px_220px] items-center justify-end gap-x-3">
                                <div className="text-[8px] text-right tempo-muted/80 uppercase tracking-[0.14em] tempo-mono whitespace-nowrap">Fee Token Amount Spending Limits</div>
                                <div className="w-[220px] text-[11px] text-foreground tempo-mono whitespace-nowrap text-right">
                                    {formatAccessKeyDisplayAmount(accessKeyFeeTokenAmountRaw, selectedFeeTokenDecimals)}
                                </div>
                            </div>
                        ) : null}
                        {accessKeyWindowError ? (
                            <div className="w-[420px] text-[10px] tempo-status-error text-right">
                                {accessKeyWindowError}
                            </div>
                        ) : null}
                    </div>
                ) : null}
                {canUseAccessKeyCapability && !hasStoredAccessKey && !isAccessKeyLoading ? (
                    <div className="text-[10px] tempo-muted">
                        No local access key found for this wallet. Create one in Settings first.
                    </div>
                ) : null}
                <div className="flex items-center justify-between gap-4">
                    <div className="text-[11px] tempo-muted uppercase tracking-wider">Use Custom Fee Token</div>
                    <Switch
                        checked={useCustomFeeToken}
                        onCheckedChange={(checked) => {
                            setUseCustomFeeToken(checked)
                            if (!checked) {
                                setIsFeeTokenPopoverOpen(false)
                            }
                        }}
                        disabled={readOnly || !canUseCustomFeeTokenCapability}
                        aria-label="Toggle custom fee token"
                    />
                </div>
                {useCustomFeeToken ? (
                    <div className="flex flex-col items-end gap-1 mb-1">
                        <div className="w-[320px] grid grid-cols-[84px_220px] items-center justify-end gap-x-3">
                            <div className="text-[8px] text-right tempo-muted/80 uppercase tracking-[0.14em] tempo-mono whitespace-nowrap">Fee Token</div>
                            <div className="w-[220px] flex justify-end">
                                <Popover open={readOnly ? false : isFeeTokenPopoverOpen} onOpenChange={setIsFeeTokenPopoverOpen}>
                                    <PopoverTrigger asChild>
                                        <button
                                            type="button"
                                            disabled={readOnly}
                                            className="flex h-6 w-[144px] items-center justify-between border-0 bg-transparent px-0 text-right text-[11px] text-foreground tempo-mono focus-visible:outline-none disabled:cursor-default disabled:opacity-100 cursor-pointer"
                                        >
                                            <span className="truncate">
                                                {systemSupportedFeeTokens.find(
                                                    (token) => token.address.toLowerCase() === selectedCustomFeeTokenAddress.toLowerCase(),
                                                )?.symbol ?? "PathUSD"}
                                            </span>
                                            <ChevronsUpDown className="ml-2 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                        </button>
                                    </PopoverTrigger>
                                    <PopoverContent
                                        align="end"
                                        sideOffset={8}
                                        className="w-40 p-1 tempo-popover rounded-lg shadow-none"
                                    >
                                        <div className="flex flex-col">
                                            {systemSupportedFeeTokens.map((token) => {
                                                const isSelected = token.address.toLowerCase() === selectedCustomFeeTokenAddress.toLowerCase()
                                                return (
                                                    <button
                                                        key={token.address}
                                                        type="button"
                                                        onClick={() => {
                                                            setSelectedCustomFeeTokenAddress(token.address as Address)
                                                            setIsFeeTokenPopoverOpen(false)
                                                        }}
                                                        className="flex items-center justify-between rounded-md px-2 py-1.5 text-[11px] tempo-mono text-left hover:bg-muted/50 cursor-pointer"
                                                    >
                                                        <span>{token.symbol}</span>
                                                        {isSelected ? <Check className="h-3.5 w-3.5" /> : null}
                                                    </button>
                                                )
                                            })}
                                        </div>
                                    </PopoverContent>
                                </Popover>
                            </div>
                        </div>
                    </div>
                ) : null}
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
                            <div className="-mx-6 px-6 pt-6 tempo-t-border">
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
                                    disabled={
                                        connection.status !== 'connected'
                                        || !address
                                        || isRefreshing
                                        || isScheduleConfigInvalid
                                        || isAccessKeyConfigInvalid
                                    }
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
