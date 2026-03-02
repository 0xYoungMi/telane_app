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
import { Address, Hex, createPublicClient, encodeFunctionData, http, maxUint256 } from "viem"
import { tempoModerato } from "viem/chains"
import { Abis, Account, Actions, WebCryptoP256 } from "viem/tempo"
import { useConnection, useWalletClient } from "wagmi"
import { executeRun, Item, PayrollRunStatus, submitScheduledTxRequests, submitTxs } from "@/lib/api/runs"
import { buildTransferWithMemoCall } from "@/lib/chain/tempo"
import {
    deleteAccessKeyPairFromIndexedDb,
    getLatestAccessKeyByAccountAddress,
    saveAccessKeyPairToIndexedDb,
    type StoredAccessKeyPair,
} from "@/lib/access-key-storage"
import { useBillingStore } from "@/stores/use-billing-store"
import { useSupportedTokensStore } from "@/stores/use-supported-tokens-store"

const DEFAULT_PATH_USD = "0x20c0000000000000000000000000000000000000" as Address
const ACCOUNT_KEYCHAIN_PRECOMPILE = "0xaaaaaaaa00000000000000000000000000000000" as const

const RESERVED_NONCE_KEYS_PER_RUN = BigInt(32)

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
        title: 'Processing Transactions',
        description: 'Process the transaction flow for this run.',
        activeMessage: 'Processing transactions...',
        successMessage: 'Transactions processed.',
        failedMessage: 'Failed to process transactions.',
        pendingMessage: 'Processing transactions'
    }
]

export type ExecuteWizardModalProps = {
    open: boolean
    onOpenChange: (open: boolean) => void
    wizardMode: 'fresh' | 'resume'
    runId: string
    runIndex: number
    runStatus: PayrollRunStatus
    runMetadata?: Record<string, unknown> | null
    runWalletAddress: Address
    runFeeTokenAddress?: Address | null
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
    runIndex,
    runStatus,
    runMetadata,
    runWalletAddress,
    runFeeTokenAddress,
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
    const { data: walletClient } = useWalletClient()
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
    const [isAccessKeyLoading, setIsAccessKeyLoading] = useState(false)
    const [activeAccessKeyRecord, setActiveAccessKeyRecord] = useState<StoredAccessKeyPair | null>(null)
    const [isNewAccessKey, setIsNewAccessKey] = useState(false)
    const [accessKeyOnchainExpiry, setAccessKeyOnchainExpiry] = useState<bigint | null>(null)
    const [accessKeyRemainingLimitRaw, setAccessKeyRemainingLimitRaw] = useState<bigint | null>(null)
    const [accessKeyPreparationError, setAccessKeyPreparationError] = useState<string | null>(null)
    const [isPreparingAccessKey, setIsPreparingAccessKey] = useState(false)

    const [executingRunStatus, setExecutingRunStatus] = useState(ExecutionStepStatus.pending)
    const [executingTransactionStatus, setExecutingTransactionStatus] = useState(ExecutionStepStatus.pending)
    const [processingMode, setProcessingMode] = useState<'direct' | 'scheduled'>('direct')
    const [processingStatusText, setProcessingStatusText] = useState<string | null>(null)
    const [processingTotalCount, setProcessingTotalCount] = useState(0)
    const [processingBroadcastedCount, setProcessingBroadcastedCount] = useState(0)
    const [processingFailedCount, setProcessingFailedCount] = useState(0)
    const [phase, setPhase] = useState<ExecuteWizardPhase>(
        wizardMode === 'fresh' ? ExecuteWizardPhase.Config : ExecuteWizardPhase.Executing,
    )
    const [isOptionsExpanded, setIsOptionsExpanded] = useState(
        wizardMode === 'fresh' ? true : false,
    )
    const [executingRunFailureReason, setExecutingRunFailureReason] = useState<'wallet_mismatch' | null>(null)
    const [executeRunErrorMessage, setExecuteRunErrorMessage] = useState<string | null>(null)
    const broadcastedSequencesRef = useRef<Set<number>>(new Set())
    const failedSequencesRef = useRef<Set<number>>(new Set())
    const enteredExecutingTransactionRef = useRef(false)
    const pauseFlagInitializedRef = useRef(false)
    const successCountdownRef = useRef(3)
    const [isPaused, setIsPaused] = useState(false)
    const successIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
    const [showSendConfirm, setShowSendConfirm] = useState(false)
    const hasInitializedFreshRef = useRef(false)
    const [isRefreshing, setIsRefreshing] = useState(false)
    const canToggleUseAccessKey = canUseAccessKeyCapability && isConnected && Boolean(address)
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
        const requiresExpiryInput =
            wizardMode !== 'fresh' || isNewAccessKey || accessKeyOnchainExpiry === null
        if (wizardMode === 'fresh' && !isNewAccessKey && accessKeyOnchainExpiry !== null) {
            if (accessKeyOnchainExpiry <= BigInt(0)) {
                return null
            }
            if (!useScheduledTx || typeof validBefore !== 'number') {
                return null
            }
            return BigInt(validBefore) <= accessKeyOnchainExpiry
                ? null
                : 'Current access key expires before scheduled expiry. Adjust Valid Before or create a new access key.'
        }
        if (requiresExpiryInput && !accessKeyExpiresAtInput) {
            return "Access key expiry is required."
        }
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
    const requiresAccessKeyExpiryInput = useAccessKey && (
        wizardMode !== 'fresh'
        || isNewAccessKey
        || accessKeyOnchainExpiry === null
    )
    const isAccessKeyConfigInvalid = useAccessKey && (
        isPreparingAccessKey
        || Boolean(accessKeyPreparationError)
        || !activeAccessKeyRecord
        || (requiresAccessKeyExpiryInput && !accessKeyExpiresAtInput)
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
    const needsAccessKeyLimitUpdate = useAccessKey
        && wizardMode === 'fresh'
        && !isNewAccessKey
        && accessKeyRemainingLimitRaw !== null
        && accessKeyRemainingLimitRaw < accessKeyTokenAmountRaw
    const allSuccess = [
        executingRunStatus,
        executingTransactionStatus,
    ].every((status) => status === ExecutionStepStatus.success)

    const shouldShowRefreshStatus = isPaused
        && executingTransactionStatus === ExecutionStepStatus.pending

    const getStepStatus = useCallback((key: ExecutionStepKeys) => {
        switch (key) {
            case ExecutionStepKeys.ExecutingRun:
                return executingRunStatus
            case ExecutionStepKeys.ExecutingTransaction:
                return executingTransactionStatus
            default:
                return ExecutionStepStatus.pending
        }
    }, [
        executingRunStatus,
        executingTransactionStatus,
    ])

    const canCloseModal = useMemo(() => {
        const isAnyStepActive = [
            executingRunStatus,
            executingTransactionStatus,
        ].includes(ExecutionStepStatus.active)

        return !isAnyStepActive && !isRefreshing
    }, [
        executingRunStatus,
        executingTransactionStatus,
        isRefreshing
    ])

    const formatUnixSecondsForInput = useCallback((seconds: bigint) => {
        const millis = Number(seconds) * 1000
        if (!Number.isFinite(millis) || millis <= 0) {
            return ""
        }
        const value = new Date(millis)
        return new Date(value.getTime() - value.getTimezoneOffset() * 60000)
            .toISOString()
            .slice(0, 16)
    }, [])

    const createReplacementAccessKey = useCallback(async (accountAddress: Address) => {
        const keyPair = await WebCryptoP256.createKeyPair()
        const accessKey = Account.fromWebCryptoP256(keyPair, { access: accountAddress })
        const record = await saveAccessKeyPairToIndexedDb(accountAddress, accessKey.accessKeyAddress, keyPair)
        setActiveAccessKeyRecord(record)
        setIsNewAccessKey(true)
        setAccessKeyExpiresAtInput("")
        setAccessKeyOnchainExpiry(null)
        setAccessKeyRemainingLimitRaw(null)
        setAccessKeyPreparationError(null)
        return record
    }, [])

    const loadAccessKeyState = useCallback(async (
        accountAddress: Address,
        forceCreateNew = false,
        allowCreateNew = true,
    ) => {
        setIsPreparingAccessKey(true)
        setAccessKeyPreparationError(null)
        const publicClient = createPublicClient({
            chain: tempoModerato,
            transport: http(),
        })

        try {
            const record = forceCreateNew ? null : await getLatestAccessKeyByAccountAddress(accountAddress)

            if (forceCreateNew && activeAccessKeyRecord) {
                await deleteAccessKeyPairFromIndexedDb(activeAccessKeyRecord.id)
            }

            if (!record) {
                if (!allowCreateNew) {
                    setActiveAccessKeyRecord(null)
                    setIsNewAccessKey(false)
                    setAccessKeyOnchainExpiry(null)
                    setAccessKeyRemainingLimitRaw(null)
                    setAccessKeyPreparationError('Access key not found in IndexedDB')
                    return
                }
                await createReplacementAccessKey(accountAddress)
                return
            }

            setActiveAccessKeyRecord(record)

            const [keyInfo, remaining] = await Promise.all([
                publicClient.readContract({
                    address: ACCOUNT_KEYCHAIN_PRECOMPILE,
                    abi: Abis.accountKeychain,
                    functionName: 'getKey',
                    args: [accountAddress, record.accessKeyAddress as Address],
                }),
                publicClient.readContract({
                    address: ACCOUNT_KEYCHAIN_PRECOMPILE,
                    abi: Abis.accountKeychain,
                    functionName: 'getRemainingLimit',
                    args: [accountAddress, record.accessKeyAddress as Address, runTokenAddress as Address],
                }),
            ])

            const parsed = keyInfo as {
                keyId?: string
                expiry?: bigint
                enforceLimits?: boolean
                isRevoked?: boolean
            }

            const normalizedStored = record.accessKeyAddress.toLowerCase()
            const onchainKeyId = (parsed.keyId ?? '').toLowerCase()
            const isZeroKey = /^0x0{40}$/.test(onchainKeyId)

            if (!onchainKeyId || isZeroKey || onchainKeyId !== normalizedStored) {
                setIsNewAccessKey(true)
                setAccessKeyOnchainExpiry(null)
                setAccessKeyRemainingLimitRaw(null)
                return
            }

            const expiry = typeof parsed.expiry === 'bigint' ? parsed.expiry : BigInt(String(parsed.expiry ?? 0))
            const nowSec = BigInt(Math.floor(Date.now() / 1000))
            if (Boolean(parsed.isRevoked) || (expiry > BigInt(0) && expiry <= nowSec)) {
                if (!allowCreateNew) {
                    await deleteAccessKeyPairFromIndexedDb(record.id)
                    setActiveAccessKeyRecord(null)
                    setIsNewAccessKey(false)
                    setAccessKeyOnchainExpiry(null)
                    setAccessKeyRemainingLimitRaw(null)
                    setAccessKeyPreparationError('Current access key is no longer valid')
                    return
                }
                await deleteAccessKeyPairFromIndexedDb(record.id)
                await createReplacementAccessKey(accountAddress)
                return
            }

            const remainingLimit = typeof remaining === 'bigint' ? remaining : BigInt(String(remaining))
            setIsNewAccessKey(false)
            setAccessKeyOnchainExpiry(expiry)
            setAccessKeyRemainingLimitRaw(parsed.enforceLimits ? remainingLimit : maxUint256)
            if (expiry > BigInt(0)) {
                setAccessKeyExpiresAtInput(formatUnixSecondsForInput(expiry))
            }
        } catch (error) {
            setAccessKeyPreparationError(error instanceof Error ? error.message : 'Failed to prepare access key')
            setActiveAccessKeyRecord(null)
            setIsNewAccessKey(false)
            setAccessKeyOnchainExpiry(null)
            setAccessKeyRemainingLimitRaw(null)
        } finally {
            setIsPreparingAccessKey(false)
        }
    }, [
        activeAccessKeyRecord,
        createReplacementAccessKey,
        formatUnixSecondsForInput,
        runTokenAddress,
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

    const submitBroadcastedTxInBackground = useCallback((entry: { txSequence: number; txHash: string }) => {
        void (async () => {
            for (let attempt = 0; attempt < 3; attempt += 1) {
                try {
                    await submitTxs(runId, { entries: [entry] })
                    return
                } catch (error) {
                    if (attempt === 2) {
                        console.warn('Failed to submit tx hash in background:', error, entry)
                        return
                    }
                    await new Promise((resolve) => setTimeout(resolve, (attempt + 1) * 500))
                }
            }
        })()
    }, [runId])

    const handleProcessTransaction = useCallback(async () => {
        setExecutingTransactionStatus(ExecutionStepStatus.active)

        try {
            if (!address) {
                throw new Error('wallet address not available')
            }

            const normalizedWalletAddress = address.toLowerCase()
            const publicClient = createPublicClient({
                chain: tempoModerato,
                transport: http(),
            })

            let accessKeyRecord:
                | Awaited<ReturnType<typeof getLatestAccessKeyByAccountAddress>>
                | null = null
            let accessKeyAccount:
                | ReturnType<typeof Account.fromWebCryptoP256>
                | null = null

            if (useAccessKey) {
                accessKeyRecord = activeAccessKeyRecord ?? await getLatestAccessKeyByAccountAddress(address)
                if (!accessKeyRecord?.keyPair || !accessKeyRecord.accessKeyAddress) {
                    throw new Error('access key not found in IndexedDB')
                }

                if (!walletClient) {
                    throw new Error('wallet client not available')
                }

                if (!isNewAccessKey && needsAccessKeyLimitUpdate) {
                    const updateLimitData = encodeFunctionData({
                        abi: Abis.accountKeychain,
                        functionName: 'updateSpendingLimit',
                        args: [
                            accessKeyRecord.accessKeyAddress as Address,
                            runTokenAddress as Address,
                            accessKeyTokenAmountRaw,
                        ],
                    })

                    const updateLimitPayload = {
                        account: normalizedWalletAddress as Address,
                        chain: tempoModerato,
                        calls: [{ to: ACCOUNT_KEYCHAIN_PRECOMPILE, data: updateLimitData }],
                        feeToken: effectiveFeeTokenAddress,
                    } satisfies Parameters<NonNullable<typeof walletClient>['sendTransaction']>[0]

                    const updateLimitHash = await walletClient.sendTransaction(updateLimitPayload)
                    await publicClient.waitForTransactionReceipt({ hash: updateLimitHash })
                    await new Promise((resolve) => setTimeout(resolve, 2000))
                    setAccessKeyRemainingLimitRaw(accessKeyTokenAmountRaw)
                }

                if (isNewAccessKey) {
                    if (!accessKeyExpiresAtInput) {
                        throw new Error('access key expiry is required')
                    }

                    const accessKeyExpiry = BigInt(Math.floor(new Date(accessKeyExpiresAtInput).getTime() / 1000))
                    const authorizeKeyData = encodeFunctionData({
                        abi: Abis.accountKeychain,
                        functionName: 'authorizeKey',
                        args: [
                            accessKeyRecord.accessKeyAddress as Address,
                            1,
                            accessKeyExpiry,
                            true,
                            [{ token: runTokenAddress as Address, amount: accessKeyTokenAmountRaw }],
                        ],
                    })

                    const authorizeKeyPayload = {
                        account: normalizedWalletAddress as Address,
                        chain: tempoModerato,
                        calls: [{ to: ACCOUNT_KEYCHAIN_PRECOMPILE, data: authorizeKeyData }],
                        feeToken: effectiveFeeTokenAddress,
                    } satisfies Parameters<NonNullable<typeof walletClient>['sendTransaction']>[0]

                    const authorizeKeyHash = await walletClient.sendTransaction(authorizeKeyPayload)
                    await publicClient.waitForTransactionReceipt({ hash: authorizeKeyHash })
                    await new Promise((resolve) => setTimeout(resolve, 2000))
                    setIsNewAccessKey(false)
                    setAccessKeyOnchainExpiry(accessKeyExpiry)
                    setAccessKeyRemainingLimitRaw(accessKeyTokenAmountRaw)
                }

                accessKeyAccount = Account.fromWebCryptoP256(
                    accessKeyRecord.keyPair as Awaited<ReturnType<typeof WebCryptoP256.createKeyPair>>,
                    { access: address as Address },
                )
            }

            const groupedItems = new Map<number, Item[]>()
            for (const item of items) {
                const sequenceItems = groupedItems.get(item.txSequence)
                if (sequenceItems) {
                    sequenceItems.push(item)
                } else {
                    groupedItems.set(item.txSequence, [item])
                }
            }

            const sequences = Array.from(groupedItems.keys()).sort((a, b) => a - b)
            const nextProcessingMode = scheduled ? 'scheduled' : 'direct'
            const sequencesToProcess = nextProcessingMode === 'direct'
                ? sequences.filter((txSequence) => !broadcastedSequencesRef.current.has(txSequence))
                : sequences
            setProcessingMode(nextProcessingMode)
            setProcessingTotalCount(sequences.length)
            setProcessingBroadcastedCount(broadcastedSequencesRef.current.size)
            failedSequencesRef.current = new Set()
            setProcessingFailedCount(0)

            if (sequencesToProcess.length === 0) {
                if (nextProcessingMode === 'direct') {
                    setProcessingStatusText(`${broadcastedSequencesRef.current.size} / ${sequences.length} broadcasted`)
                } else {
                    setProcessingStatusText('Submitting to backend...')
                }
                setExecutingTransactionStatus(ExecutionStepStatus.success)
                return
            }

            const signedEntries: Array<{
                txSequence: number
                nonceKey: bigint
                nonce: bigint
                serializedTransaction: Hex
            }> = []
            const signerMode = useAccessKey ? 'access-key' : 'wallet'
            const runIndexBig = BigInt(runIndex)
            if (runIndexBig <= BigInt(0)) {
                throw new Error('run index is invalid')
            }
            const nonceKeyStart =
                (maxUint256 - BigInt(1)) - ((runIndexBig - BigInt(1)) * RESERVED_NONCE_KEYS_PER_RUN)

            setProcessingStatusText(
                nextProcessingMode === 'scheduled'
                    ? `Signing ${sequencesToProcess.length} transactions...`
                    : useConcurrentTx
                        ? `Signing ${sequencesToProcess.length} transactions...`
                        : `Processing tx ${broadcastedSequencesRef.current.size + 1} of ${sequences.length}`,
            )

            for (const txSequence of sequencesToProcess) {
                const sequenceItems = groupedItems.get(txSequence) ?? []
                const calls = sequenceItems
                    .map((item) => ({
                        tokenAddress: runTokenAddress as Address,
                        to: item.payeeAddress as Address,
                        amount: item.amount!,
                        memo: item.memo! as Hex,
                    }))
                    .map((call) => buildTransferWithMemoCall(runTokenAddress as Address, call))

                if (txSequence <= 0 || txSequence > Number(RESERVED_NONCE_KEYS_PER_RUN)) {
                    throw new Error('tx sequence exceeds reserved nonce key range')
                }

                const nonceKey = nonceKeyStart - (BigInt(txSequence) - BigInt(1))
                const nonce = BigInt(await Actions.nonce.getNonce(
                    publicClient,
                    {
                        account: address as Address,
                        nonceKey,
                    },
                ))

                const txPayload: {
                    calls: ReturnType<typeof buildTransferWithMemoCall>[]
                    feeToken: Address
                    nonceKey: bigint
                    nonce: number
                    validAfter?: number
                    validBefore?: number
                } = {
                    calls,
                    feeToken: effectiveFeeTokenAddress as Address,
                    nonceKey,
                    nonce: Number(nonce),
                }

                if (scheduled && typeof validAfter === "number") {
                    txPayload.validAfter = validAfter
                }
                if (scheduled && typeof validBefore === "number") {
                    txPayload.validBefore = validBefore
                }

                let serializedTransaction: Hex

                if (signerMode === 'access-key') {
                    if (!accessKeyAccount) {
                        throw new Error('access key account not available')
                    }
                    const accessKeySigningPayload = {
                        ...txPayload,
                    } satisfies Parameters<typeof accessKeyAccount.signTransaction>[0]
                    serializedTransaction = await accessKeyAccount.signTransaction(
                        accessKeySigningPayload,
                    )
                } else {
                    if (!walletClient) {
                        throw new Error('wallet client not available')
                    }
                    const walletSigningPayload = {
                        ...txPayload,
                        account: address as Address,
                        chain: tempoModerato,
                    } satisfies Parameters<NonNullable<typeof walletClient>['signTransaction']>[0]
                    serializedTransaction = await walletClient.signTransaction(walletSigningPayload)
                }

                signedEntries.push({
                    txSequence,
                    nonceKey,
                    nonce,
                    serializedTransaction,
                })
            }

            if (scheduled) {
                const accessKeyAddress = signerMode === 'access-key'
                    ? accessKeyRecord?.accessKeyAddress
                    : undefined
                if (signerMode === 'access-key' && !accessKeyAddress) {
                    throw new Error('access key client not available')
                }
                setProcessingStatusText('Submitting to backend...')
                await submitScheduledTxRequests(runId, {
                    entries: signedEntries.map((entry) => ({
                        txSequence: entry.txSequence,
                        nonceKey: entry.nonceKey.toString(),
                        nonce: entry.nonce.toString(),
                        validAfter: validAfter!,
                        validBefore: validBefore!,
                        serializedTransaction: entry.serializedTransaction,
                        isAccessKeySignature: useAccessKey || undefined,
                        accessKeyAddress,
                        isFeeToken: true,
                        feeTokenAddress: effectiveFeeTokenAddress,
                    })),
                    concurrent: useConcurrentTx,
                })
            } else if (useConcurrentTx) {
                setProcessingStatusText(`Broadcasting ${signedEntries.length} transactions...`)
                const broadcastResults = await Promise.allSettled(
                    signedEntries.map(async (entry) => {
                        const txHash = await publicClient.sendRawTransaction({
                            serializedTransaction: entry.serializedTransaction,
                        })
                        return {
                            txSequence: entry.txSequence,
                            txHash,
                        }
                    }),
                )

                let failedCount = 0
                for (const result of broadcastResults) {
                    if (result.status === 'fulfilled') {
                        broadcastedSequencesRef.current.add(result.value.txSequence)
                        setProcessingBroadcastedCount(broadcastedSequencesRef.current.size)
                        submitBroadcastedTxInBackground(result.value)
                    } else {
                        failedCount += 1
                    }
                }

                failedSequencesRef.current = new Set(
                    signedEntries
                        .map((entry, index) => ({ entry, result: broadcastResults[index] }))
                        .filter(
                            (
                                item,
                            ): item is { entry: typeof signedEntries[number]; result: PromiseRejectedResult } =>
                                item.result.status === 'rejected',
                        )
                        .map((item) => item.entry.txSequence),
                )
                setProcessingFailedCount(failedSequencesRef.current.size || failedCount)
                if (failedCount > 0) {
                    throw new Error('Some transactions failed to broadcast')
                }
                setProcessingStatusText(`${broadcastedSequencesRef.current.size} / ${sequences.length} broadcasted`)
            } else {
                let currentBroadcastedCount = broadcastedSequencesRef.current.size
                for (const entry of signedEntries) {
                    setProcessingStatusText(`Processing tx ${currentBroadcastedCount + 1} of ${sequences.length}`)
                    let txHash: Hex
                    try {
                        txHash = await publicClient.sendRawTransaction({
                            serializedTransaction: entry.serializedTransaction,
                        })
                    } catch (error) {
                        failedSequencesRef.current = new Set([entry.txSequence])
                        setProcessingFailedCount(failedSequencesRef.current.size)
                        throw error
                    }
                    const submittedEntry = {
                        txSequence: entry.txSequence,
                        txHash,
                    }
                    broadcastedSequencesRef.current.add(entry.txSequence)
                    currentBroadcastedCount = broadcastedSequencesRef.current.size
                    setProcessingBroadcastedCount(currentBroadcastedCount)
                    submitBroadcastedTxInBackground(submittedEntry)
                }
                setProcessingStatusText(`${broadcastedSequencesRef.current.size} / ${sequences.length} broadcasted`)
            }

            setExecutingTransactionStatus(ExecutionStepStatus.success)
        } catch (error) {
            console.error('Failed to submit transaction:', error)
            setExecutingTransactionStatus(ExecutionStepStatus.failed)
        }
    }, [
        accessKeyExpiresAtInput,
        accessKeyTokenAmountRaw,
        activeAccessKeyRecord,
        address,
        effectiveFeeTokenAddress,
        isNewAccessKey,
        items,
        needsAccessKeyLimitUpdate,
        runId,
        runTokenAddress,
        scheduled,
        submitBroadcastedTxInBackground,
        useAccessKey,
        useConcurrentTx,
        validAfter,
        validBefore,
        walletClient,
        runIndex,
    ])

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
                const accessKeyRecord = activeAccessKeyRecord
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
                accessKeyExpiresAt: useAccessKey && accessKeyExpiresAtInput
                    ? Math.floor(new Date(accessKeyExpiresAtInput).getTime() / 1000)
                    : undefined,
                accessKeyTokenAmountLimit: useAccessKey ? accessKeyTokenAmountRaw.toString() : undefined,
            })
            setExecutingRunStatus(ExecutionStepStatus.success)
        } catch (error) {
            console.error('Failed to execute run:', error)
            const message = (error as { message?: string })?.message
            if (message === 'The run is not in a valid state for this operation') {
                setExecuteRunErrorMessage('Run status changed. Please refresh and try again.')
            } else if (message) {
                setExecuteRunErrorMessage(message)
            }
            setExecutingRunStatus(ExecutionStepStatus.failed)
        }
    }, [
        accessKeyExpiresAtInput,
        accessKeyTokenAmountRaw,
        activeAccessKeyRecord,
        address,
        effectiveFeeTokenAddress,
        runId,
        runWalletAddress,
        scheduled,
        useAccessKey,
        useConcurrentTx,
        validAfter,
        validBefore,
    ])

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
        failedSequencesRef.current = new Set()
        setProcessingStatusText(null)
        setProcessingFailedCount(0)
        setExecutingTransactionStatus(ExecutionStepStatus.pending)
    }, [])

    const handleRefreshStatus = useCallback(async () => {
        setIsRefreshing(true)
        await refreshRun()
        setIsRefreshing(false)
    }, [refreshRun])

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
            setActiveAccessKeyRecord(null)
            setIsNewAccessKey(false)
            setAccessKeyOnchainExpiry(null)
            setAccessKeyRemainingLimitRaw(null)
            setAccessKeyPreparationError(null)
            if (wizardMode === 'fresh') {
                setUseAccessKey(false)
            }
            setIsAccessKeyLoading(false)
            return
        }

        let active = true
        setIsAccessKeyLoading(true)
        getLatestAccessKeyByAccountAddress(address)
            .then((record) => {
                if (!active) return
                setActiveAccessKeyRecord(record)
            })
            .catch(() => {
                if (!active) return
                setActiveAccessKeyRecord(null)
            })
            .finally(() => {
                if (active) setIsAccessKeyLoading(false)
            })

        return () => {
            active = false
        }
    }, [address, isConnected, wizardMode])

    useEffect(() => {
        if (!useAccessKey || !address || !isConnected) {
            return
        }

        void loadAccessKeyState(address as Address, false, wizardMode === 'fresh')
    }, [address, isConnected, loadAccessKeyState, useAccessKey, wizardMode])

    useEffect(() => {
        if (wizardMode !== 'fresh') {
            return
        }
        if (!useAccessKey) {
            return
        }
        if (!isNewAccessKey && accessKeyOnchainExpiry !== null) {
            return
        }
        if (useScheduledTx) {
            if (!scheduledValidBeforeInput) {
                if (accessKeyExpiresAtInput) {
                    setAccessKeyExpiresAtInput("")
                }
                return
            }
            if (accessKeyExpiresAtInput !== scheduledValidBeforeInput) {
                setAccessKeyExpiresAtInput(scheduledValidBeforeInput)
            }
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
    }, [
        accessKeyExpiresAtInput,
        accessKeyOnchainExpiry,
        isNewAccessKey,
        scheduledValidBeforeInput,
        useAccessKey,
        useScheduledTx,
        wizardMode,
    ])

    useEffect(() => {
        if (wizardMode !== 'fresh') {
            return
        }
        if (!canUseCustomFeeTokenCapability) {
            setUseCustomFeeToken(false)
        }
    }, [canUseCustomFeeTokenCapability, wizardMode])

    useEffect(() => {
        if (wizardMode !== 'fresh') {
            return
        }
        const exists = systemSupportedFeeTokens.some(
            (token) => token.address.toLowerCase() === selectedCustomFeeTokenAddress.toLowerCase(),
        )
        if (!exists) {
            setSelectedCustomFeeTokenAddress(pathUsdAddress)
        }
    }, [pathUsdAddress, selectedCustomFeeTokenAddress, systemSupportedFeeTokens, wizardMode])

    useEffect(() => {
        if (wizardMode !== 'fresh') {
            return
        }
        if (!canUseConcurrentTxCapability) {
            setUseConcurrentTx(false)
        }
    }, [canUseConcurrentTxCapability, wizardMode])

    useEffect(() => {
        if (wizardMode !== 'fresh') {
            return
        }
        if (!canUseScheduledTxCapability) {
            setUseScheduledTx(false)
        }
    }, [canUseScheduledTxCapability, wizardMode])

    useEffect(() => {
        if (executingRunStatus !== ExecutionStepStatus.success) return
        if (executingTransactionStatus !== ExecutionStepStatus.pending) return
        if (runStatus !== PayrollRunStatus.EXECUTING) return
        if (enteredExecutingTransactionRef.current) return
        if (isPaused) return
        setTimeout(() => {
            enteredExecutingTransactionRef.current = true
            handleProcessTransaction()
        }, 0)
    }, [executingRunStatus, executingTransactionStatus, handleProcessTransaction, isPaused, runStatus])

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
        }, 0)
    }, [runStatus])

    useEffect(() => {
        if (!open) {
            hasInitializedFreshRef.current = false
            return
        }
        if (wizardMode !== 'fresh') {
            setTimeout(() => {
                const metadata = (runMetadata ?? {}) as {
                    scheduled?: { enabled?: boolean; validAfter?: number; validBefore?: number }
                    concurrent?: { enabled?: boolean }
                    accessKey?: { enabled?: boolean; expiresAt?: number }
                }
                const toLocalInputValue = (epochSeconds?: number) => {
                    if (typeof epochSeconds !== 'number' || !Number.isFinite(epochSeconds)) return ""
                    const date = new Date(epochSeconds * 1000)
                    return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
                        .toISOString()
                        .slice(0, 16)
                }

                setIsOptionsExpanded(true)
                setUseScheduledTx(metadata.scheduled?.enabled === true)
                setScheduledValidAfterInput(toLocalInputValue(metadata.scheduled?.validAfter))
                setScheduledValidBeforeInput(toLocalInputValue(metadata.scheduled?.validBefore))
                setUseConcurrentTx(metadata.concurrent?.enabled === true)
                setUseAccessKey(metadata.accessKey?.enabled === true)
                setAccessKeyExpiresAtInput(toLocalInputValue(metadata.accessKey?.expiresAt))
                const feeTokenAddress = runFeeTokenAddress?.toLowerCase() as Address | undefined
                setUseCustomFeeToken(
                    Boolean(feeTokenAddress) && feeTokenAddress !== normalizedRunTokenAddress,
                )
                if (feeTokenAddress) {
                    setSelectedCustomFeeTokenAddress(feeTokenAddress)
                }
                broadcastedSequencesRef.current = new Set()
                failedSequencesRef.current = new Set()
                enteredExecutingTransactionRef.current = false
                setProcessingMode(metadata.scheduled?.enabled === true ? 'scheduled' : 'direct')
                setProcessingStatusText(null)
                setProcessingTotalCount(0)
                setProcessingBroadcastedCount(0)
                setProcessingFailedCount(0)
                setPhase(ExecuteWizardPhase.Executing)
                setExecutingRunStatus(ExecutionStepStatus.success)
                setExecutingTransactionStatus(ExecutionStepStatus.pending)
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
            broadcastedSequencesRef.current = new Set()
            failedSequencesRef.current = new Set()
            enteredExecutingTransactionRef.current = false
            pauseFlagInitializedRef.current = true

            setExecutingRunStatus(ExecutionStepStatus.pending)
            setExecutingTransactionStatus(ExecutionStepStatus.pending)
            setProcessingMode('direct')
            setProcessingStatusText(null)
            setProcessingTotalCount(0)
            setProcessingBroadcastedCount(0)
            setProcessingFailedCount(0)
            setShowSendConfirm(false)
            setExecutingRunFailureReason(null)
            successCountdownRef.current = 3
        }, 0)
    }, [defaultFeeTokenAddress, normalizedRunTokenAddress, open, runFeeTokenAddress, runMetadata, wizardMode])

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
                        {!readOnly && wizardMode === 'fresh' && !isNewAccessKey && activeAccessKeyRecord ? (
                            <div className="w-[420px] flex justify-end mb-1">
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 px-2 text-[11px] tempo-mono tempo-muted hover:bg-muted/30 hover:!text-[var(--tempo-blue)] cursor-pointer"
                                    disabled={isPreparingAccessKey || !address}
                                    onClick={() => {
                                        if (!address) return
                                        void loadAccessKeyState(address as Address, true)
                                    }}
                                >
                                    Create New Access Key
                                </Button>
                            </div>
                        ) : null}
                        {isPreparingAccessKey ? (
                            <div className="w-[420px] text-[10px] tempo-muted text-right">
                                Preparing access key...
                            </div>
                        ) : null}
                        {!readOnly || accessKeyExpiresAtInput ? (
                            <div className="w-[420px] grid grid-cols-[184px_220px] items-center justify-end gap-x-3">
                                <div className="text-[8px] text-right tempo-muted/80 uppercase tracking-[0.14em] tempo-mono whitespace-nowrap">Expire At</div>
                                <div className="w-[220px] flex justify-end">
                                    <Input
                                        type="datetime-local"
                                        value={accessKeyExpiresAtInput}
                                        onChange={(event) => setAccessKeyExpiresAtInput(event.target.value)}
                                        className="tempo-datetime-compact w-[144px] h-6 !text-[11px] md:!text-[11px] tempo-mono shadow-none bg-transparent border-0 rounded-none px-0 text-right focus-visible:ring-0 focus-visible:outline-none"
                                        min={nowDateTimeLocalInput}
                                        disabled={
                                            readOnly
                                            || (wizardMode === 'fresh' && (!isNewAccessKey || useScheduledTx))
                                            || !canToggleUseAccessKey
                                        }
                                    />
                                </div>
                            </div>
                        ) : null}
                        <div className="w-[420px] grid grid-cols-[184px_220px] items-center justify-end gap-x-3">
                            <div className="text-[8px] text-right tempo-muted/80 uppercase tracking-[0.14em] tempo-mono whitespace-nowrap">Token Amount  Spending Limits</div>
                            <div className="w-[220px] text-[11px] text-foreground tempo-mono whitespace-nowrap text-right">
                                {formatAccessKeyDisplayAmount(accessKeyTokenAmountRaw, runTokenDecimals)}
                                {isFeeTokenSameAsRunToken ? " (includes 1 USD fee)" : ""}
                            </div>
                        </div>
                        {wizardMode === 'fresh' && !isNewAccessKey && accessKeyRemainingLimitRaw !== null ? (
                            <div className="w-[420px] grid grid-cols-[184px_220px] items-center justify-end gap-x-3">
                                <div className="text-[8px] text-right tempo-muted/80 uppercase tracking-[0.14em] tempo-mono whitespace-nowrap">Current Remaining Limit</div>
                                <div className="w-[220px] text-[11px] text-foreground tempo-mono whitespace-nowrap text-right">
                                    {formatAccessKeyDisplayAmount(accessKeyRemainingLimitRaw, runTokenDecimals)}
                                </div>
                            </div>
                        ) : null}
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
                        {needsAccessKeyLimitUpdate ? (
                            <div className="w-[420px] text-[10px] tempo-status-error text-right">
                                Current access key limit is insufficient. A limit update will be submitted before execution.
                            </div>
                        ) : null}
                        {accessKeyPreparationError ? (
                            <div className="w-[420px] text-[10px] tempo-status-error text-right">
                                {accessKeyPreparationError}
                            </div>
                        ) : null}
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
                                ) : (
                                    <div className="mb-6">
                                        {renderExecutionOptions(true, true)}
                                    </div>
                                )}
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
                                                        {step.key === ExecutionStepKeys.ExecutingTransaction && processingStatusText && (
                                                            <div className="text-[11px] tempo-muted tempo-mono">
                                                                {processingStatusText}
                                                            </div>
                                                        )}
                                                        {step.key === ExecutionStepKeys.ExecutingTransaction
                                                            && processingMode === 'direct'
                                                            && processingTotalCount > 0 && (
                                                                <div className="text-[11px] tempo-muted tempo-mono">
                                                                    {processingBroadcastedCount} / {processingTotalCount} broadcasted
                                                                    {" · "}
                                                                    {Math.max(processingTotalCount - processingBroadcastedCount - processingFailedCount, 0)} pending
                                                                    {" · "}
                                                                    {processingFailedCount} failed
                                                                </div>
                                                            )}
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
                                                            {processingMode === 'scheduled'
                                                                ? 'You may refresh to wait for reconciliation, or continue processing to sign and submit the scheduled requests.'
                                                                : 'You may refresh to wait for reconciliation, or continue processing if the transactions have not been sent.'}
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
                                                                                handleProcessTransaction()
                                                                            }}
                                                                            disabled={isRefreshing || isActive}
                                                                            size="sm"
                                                                            className="tempo-btn-primary cursor-pointer"
                                                                        >
                                                                            {isActive && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                                                            {isActive ? step.activeMessage : 'Confirm continue'}
                                                                        </Button>
                                                                    </>
                                                                ) : (
                                                                    <Button onClick={() => setShowSendConfirm(true)} disabled={isRefreshing || isActive} size="sm" className="tempo-btn-primary cursor-pointer">
                                                                        {processingMode === 'scheduled' ? 'Continue processing' : 'Continue processing'}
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
