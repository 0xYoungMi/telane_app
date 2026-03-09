"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { defer, from, of, Subject, Subscription } from "rxjs"
import { bufferCount, catchError, concatMap, exhaustMap, map, tap } from "rxjs/operators"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from "@/components/ui/dialog"
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Loader2, ChevronRight, ChevronDown, ChevronsUpDown, Check } from "lucide-react"
import { Address, Hex, createPublicClient, encodeFunctionData, http, maxUint256, toHex } from "viem"
import { Abis, Account, Actions, WebCryptoP256 } from "viem/tempo"
import { useConnection, useSendTransactionSync, useWalletClient } from "wagmi"
import { executeRun, Item, PayrollRunStatus, submitScheduledTxRequests, submitTxs } from "@/lib/api/runs"
import type { Run } from "@/lib/api/runs"
import { buildTransferWithMemoCall, getRunSequenceNonceKey, RESERVED_NONCE_KEYS_PER_RUN } from "@/lib/chain/tempo"
import {
    deleteAccessKeyPairFromIndexedDb,
    getLatestAccessKeyByAccountAddress,
    saveAccessKeyPairToIndexedDb,
    type StoredAccessKeyPair,
} from "@/lib/access-key-storage"
import { useBillingStore } from "@/stores/use-billing-store"
import { useSupportedTokensStore } from "@/stores/use-supported-tokens-store"
import { prepareTransactionRequest } from "viem/actions"

const DEFAULT_PATH_USD = "0x20c0000000000000000000000000000000000000" as Address
const ACCOUNT_KEYCHAIN_PRECOMPILE = "0xaaaaaaaa00000000000000000000000000000000" as const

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

type TransactionExecutionStage =
    | 'idle'
    | 'access-key-check'
    | 'access-key-limit-update'
    | 'access-key-authorize'
    | 'sign'
    | 'scheduled-submit'
    | 'broadcast'

type TransactionExecutionViewState = {
    status: ExecutionStepStatus
    mode: 'direct' | 'scheduled'
    stage: TransactionExecutionStage
    statusText: string | null
    totalCount: number
    broadcastedCount: number
    failedCount: number
    errorMessage: string | null
    sequenceOrder: number[]
    sequenceStates: Record<number, SequenceDisplayState>
}

type TransactionStageFailure = {
    stage: TransactionExecutionStage
    error: unknown
    txSequence?: number
}

type SequenceDisplayState = {
    stage: TransactionExecutionStage
    statusText: string | null
    errorMessage: string | null
    completed: boolean
}

type TransactionExecutionEvent =
    | {
        type: 'reset'
        mode: 'direct' | 'scheduled'
        totalCount: number
        broadcastedCount: number
        failedCount: number
        sequenceOrder?: number[]
    }
    | {
        type: 'stage'
        txSequence?: number
        stage: TransactionExecutionStage
        statusText: string | null
    }
    | {
        type: 'broadcasted'
        count: number
    }
    | {
        type: 'failed'
        count: number
    }
    | {
        type: 'success'
        statusText?: string | null
    }
    | {
        type: 'clear-sequence-order'
    }
    | {
        type: 'sequence-complete'
        txSequence: number
    }
    | {
        type: 'sign-progress'
        current: number
        total: number
    }
    | {
        type: 'error'
        txSequence?: number
        message: string
    }

type WizardState = {
    phase: ExecuteWizardPhase
    isPaused: boolean
    executingRunStatus: ExecutionStepStatus
    executingRunFailureReason: 'wallet_mismatch' | null
    executeRunErrorMessage: string | null
    txView: TransactionExecutionViewState
}

type WizardContext = {
    runId: string
    runIndex: number
    runWalletAddress: Address
    runStatus: PayrollRunStatus
    address?: Address
    chain: NonNullable<ReturnType<typeof useConnection>['chain']>
    items: Item[]
    activeAccessKeyRecord: StoredAccessKeyPair | null
    useAccessKey: boolean
    isNewAccessKey: boolean
    needsAccessKeyLimitUpdate: boolean
    accessKeyExpiresAtInput: string
    accessKeyTokenAmountRaw: bigint
    accessKeyFeeTokenAmountRaw: bigint | null
    effectiveFeeTokenAddress: Address
    runTokenAddress: Address
    scheduled: boolean
    validAfter?: number
    validBefore?: number
    useConcurrentTx: boolean
    canUseCustomMetadataCapability: boolean
    dispatchTransactionEvent: (event: TransactionExecutionEvent) => void
    submitBroadcastedTxsInBackground: (entries: { txSequence: number; txHash: string }[]) => void
}

type SignedEntry = {
    txSequence: number
    nonceKey: bigint
    nonce: bigint
    serializedTransaction: Hex
}

type SubmittedEntry = {
    txSequence: number
    txHash: Hex
}

type BufferedExecutionResult = {
    context: WizardContext & { address: Address }
    totalCount: number
    publicClient: ReturnType<typeof createPublicClient>
    accessKeyRecord: StoredAccessKeyPair | null
    signedEntry?: SignedEntry
    directState?: SequenceFlowState
}

type SequenceFlowState = {
    context: WizardContext & { address: Address }
    totalCount: number
    toProcessCount: number
    publicClient: ReturnType<typeof createPublicClient>
    txSequence: number
    sequenceSlot: number
    nonceKey: bigint
    txPayloadBase: {
        calls: ReturnType<typeof buildTransferWithMemoCall>[]
        feeToken: Address
        nonceKey: bigint
        validAfter?: number
        validBefore?: number
    }
    nonce?: bigint
    prepareNonce?: number
    preparedSigningRequest?: Awaited<ReturnType<typeof prepareTransactionRequest>>
    serializedTransaction?: Hex
    accessKeyRecord?: StoredAccessKeyPair | null
}

const initialTransactionExecutionViewState: TransactionExecutionViewState = {
    status: ExecutionStepStatus.pending,
    mode: 'direct',
    stage: 'idle',
    statusText: null,
    totalCount: 0,
    broadcastedCount: 0,
    failedCount: 0,
    errorMessage: null,
    sequenceOrder: [],
    sequenceStates: {},
}

const initialWizardState: WizardState = {
    phase: ExecuteWizardPhase.Config,
    isPaused: false,
    executingRunStatus: ExecutionStepStatus.pending,
    executingRunFailureReason: null,
    executeRunErrorMessage: null,
    txView: initialTransactionExecutionViewState,
}

function reduceTransactionExecutionViewState(
    state: TransactionExecutionViewState,
    event: TransactionExecutionEvent,
): TransactionExecutionViewState {
    switch (event.type) {
        case 'reset':
            return {
                ...state,
                status: ExecutionStepStatus.active,
                mode: event.mode,
                stage: 'idle',
                statusText: null,
                totalCount: event.totalCount,
                broadcastedCount: event.broadcastedCount,
                failedCount: event.failedCount,
                errorMessage: null,
            }
        case 'stage':
            return {
                ...state,
                stage: event.stage,
                statusText: event.statusText,
            }
        case 'broadcasted':
            return {
                ...state,
                broadcastedCount: event.count,
            }
        case 'failed':
            return {
                ...state,
                failedCount: event.count,
            }
        case 'success':
            return {
                ...state,
                status: ExecutionStepStatus.success,
                statusText: event.statusText ?? state.statusText,
                errorMessage: null,
            }
        case 'sign-progress':
            return {
                ...state,
                stage: 'sign',
                statusText: `Signing ${event.current} of ${event.total} transactions...`,
            }
        case 'clear-sequence-order':
            return {
                ...state,
                sequenceOrder: [],
                sequenceStates: {},
            }
        case 'error':
            return {
                ...state,
                status: ExecutionStepStatus.failed,
                errorMessage: event.message,
            }
        default:
            return state
    }
}

function createTransactionStageFailure(
    stage: TransactionExecutionStage,
    error: unknown,
    txSequence?: number,
): TransactionStageFailure {
    return { stage, error, txSequence }
}

function isTransactionStageFailure(error: unknown): error is TransactionStageFailure {
    if (!error || typeof error !== 'object') return false
    return 'stage' in error && 'error' in error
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
    runId: string
    runIndex: number
    runStatus: PayrollRunStatus
    runWalletAddress: Address
    runFeeTokenAddress?: Address | null
    runTokenAddress: Address
    runTokenDecimals: number
    fetchExecutionItems: () => Promise<Item[]>
    refreshRun: () => Promise<void>
    patchRun: (run: Run) => void
}


export function ExecuteWizardModal({
    open,
    onOpenChange,
    runId,
    runIndex,
    runStatus,
    runWalletAddress,
    runTokenAddress,
    runTokenDecimals,
    fetchExecutionItems,
    refreshRun,
    patchRun,
}: ExecuteWizardModalProps) {
    const { billingSnapshot } = useBillingStore()
    const { supportedTokens } = useSupportedTokensStore()
    const connection = useConnection()
    const { address, chainId, chain } = connection
    const isConnected = connection.status === "connected"
    const sendTransactionSync = useSendTransactionSync()
    const { data: walletClient } = useWalletClient()
    const sendTransactionSyncRef = useRef(sendTransactionSync.mutateAsync)
    const walletClientRef = useRef(walletClient)
    const currentAddressRef = useRef(address)
    const currentChainIdRef = useRef(chainId)
    sendTransactionSyncRef.current = sendTransactionSync.mutateAsync
    walletClientRef.current = walletClient
    currentAddressRef.current = address
    currentChainIdRef.current = chainId

    const normalizedRunTokenAddress = runTokenAddress.toLowerCase() as Address
    const systemSupportedTokens = useMemo(
        () => supportedTokens.filter((token) => token.isSystem && token.chainId === chainId),
        [chainId, supportedTokens],
    )
    const isRunTokenSupportedForFee = useMemo(
        () => systemSupportedTokens.some((token) => token.address.toLowerCase() === normalizedRunTokenAddress),
        [normalizedRunTokenAddress, systemSupportedTokens],
    )
    const pathUsdAddress = useMemo(() => {
        const matched = systemSupportedTokens.find(
            (token) => token.symbol === "PathUSD" && token.address,
        )
        return ((matched?.address as Address | undefined) ?? DEFAULT_PATH_USD).toLowerCase() as Address
    }, [systemSupportedTokens])
    const defaultFeeTokenAddress = isRunTokenSupportedForFee
        ? normalizedRunTokenAddress
        : pathUsdAddress
    const canUseScheduledTxCapability = Boolean(billingSnapshot?.capabilities?.["advanced:scheduled_tx"])
    const canUseConcurrentTxCapability = Boolean(billingSnapshot?.capabilities?.["advanced:concurrent_tx"])
    const canUseCustomFeeTokenCapability = Boolean(billingSnapshot?.capabilities?.["advanced:fee_token"])
    const canUseCustomMetadataCapability = Boolean(billingSnapshot?.capabilities?.["advanced:custom_metadata"])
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
    const [accessKeyFeeTokenRemainingLimitRaw, setAccessKeyFeeTokenRemainingLimitRaw] = useState<bigint | null>(null)
    const [accessKeyPreparationError, setAccessKeyPreparationError] = useState<string | null>(null)
    const [isPreparingAccessKey, setIsPreparingAccessKey] = useState(false)

    const [executionViewState, setExecutionViewState] = useState<WizardState>(initialWizardState)
    const [isOptionsExpanded, setIsOptionsExpanded] = useState(true)
    const broadcastedSequencesRef = useRef<Set<number>>(new Set())
    const failedSequencesRef = useRef<Set<number>>(new Set())
    const finalizingLockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const autoCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const [isFinalizing, setIsFinalizing] = useState(false)
    const [isCloseEnabled, setIsCloseEnabled] = useState(false)
    const [showSendConfirm, setShowSendConfirm] = useState(false)
    const [, forceValidationRerender] = useState(0)
    const hasInitializedFreshRef = useRef(false)
    const runStatusSnapshotRef = useRef<PayrollRunStatus | null>(null)
    const activeAccessKeyRecordRef = useRef<StoredAccessKeyPair | null>(null)
    const [isRefreshing, setIsRefreshing] = useState(false)
    const [executionItems, setExecutionItems] = useState<Item[]>([])
    const [itemsPreflightStatus, setItemsPreflightStatus] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle')
    const wizardContextRef = useRef<WizardContext | null>(null)
    const executeRunSubjectRef = useRef(new Subject<void>())
    const processTransactionsSubjectRef = useRef(new Subject<void>())
    const executeRunSubscriptionRef = useRef<Subscription | null>(null)
    const processTransactionsSubscriptionRef = useRef<Subscription | null>(null)
    const patchRunRef = useRef(patchRun)
    const hasPatchedRunAfterSubmitRef = useRef(false)
    const formatTransactionStageErrorRef = useRef<(stage: TransactionExecutionStage, error: unknown) => string>(
        (_stage, error) => (error instanceof Error ? error.message : 'Please retry.'),
    )
    const canToggleUseAccessKey = canUseAccessKeyCapability && isConnected && Boolean(address)

    const phase = executionViewState.phase
    const isItemsPreflightLoading = itemsPreflightStatus === 'loading'
    const isItemsPreflightReady = itemsPreflightStatus === 'ready'
    const isItemsPreflightFailed = itemsPreflightStatus === 'failed'
    const isPaused = executionViewState.isPaused
    const executingRunStatus = executionViewState.executingRunStatus
    const executingRunFailureReason = executionViewState.executingRunFailureReason
    const executeRunErrorMessage = executionViewState.executeRunErrorMessage
    const executingTransactionStatus = executionViewState.txView.status
    const processingMode = executionViewState.txView.mode
    const processingStatusText = executionViewState.txView.statusText
    const processingTotalCount = executionViewState.txView.totalCount
    const processingBroadcastedCount = executionViewState.txView.broadcastedCount
    const processingFailedCount = executionViewState.txView.failedCount
    const executingTransactionErrorMessage = executionViewState.txView.errorMessage
    patchRunRef.current = patchRun

    const assertExecutionConnectionStillValid = (
        expectedRunWalletAddress: Address,
        expectedChainId: number,
    ) => {
        const latestAddress = currentAddressRef.current?.toLowerCase()
        const latestChainId = currentChainIdRef.current

        if (!latestAddress || latestAddress !== expectedRunWalletAddress.toLowerCase()) {
            throw new Error('Connected wallet changed during execution. Please reconnect the run wallet and retry.')
        }

        if (latestChainId !== expectedChainId) {
            throw new Error(`Connected network changed during execution. Please switch back to chain ${expectedChainId} and retry.`)
        }
    }

    const nowDateTimeLocalInput = (() => {
        const now = new Date()
        return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
            .toISOString()
            .slice(0, 16)
    })()
    const getScheduledWindowError = useCallback(() => {
        if (!useScheduledTx) return null
        if (!scheduledValidAfterInput || !scheduledValidBeforeInput) return null
        const startMs = new Date(scheduledValidAfterInput).getTime()
        const endMs = new Date(scheduledValidBeforeInput).getTime()
        const nowMs = Date.now()
        if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return "Invalid schedule time."
        if (startMs <= nowMs) return "Execute after must be later than current time."
        if (endMs <= nowMs) return "Expire at must be later than current time."
        return endMs > startMs ? null : "End time must be later than start time."
    }, [scheduledValidAfterInput, scheduledValidBeforeInput, useScheduledTx])
    const scheduledWindowError = getScheduledWindowError()
    const localTimezoneLabel = (() => {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "Local"
        const offsetMinutes = -new Date().getTimezoneOffset()
        const sign = offsetMinutes >= 0 ? "+" : "-"
        const abs = Math.abs(offsetMinutes)
        const hh = String(Math.floor(abs / 60)).padStart(2, "0")
        const mm = String(abs % 60).padStart(2, "0")
        return `${tz} (UTC${sign}${hh}:${mm})`
    })()
    const formatDateTimeInputDisplay = useCallback((value: string) => {
        if (!value) return "Not set"
        return value.replace("T", " ").replace(/-/g, "/")
    }, [])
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
    const getAccessKeyWindowError = useCallback(() => {
        if (!useAccessKey) return null
        const requiresExpiryInput = isNewAccessKey || accessKeyOnchainExpiry === null
        if (!isNewAccessKey && accessKeyOnchainExpiry !== null) {
            if (accessKeyOnchainExpiry <= BigInt(0)) {
                return null
            }
            const nowSec = BigInt(Math.floor(Date.now() / 1000))
            if (accessKeyOnchainExpiry <= nowSec) {
                return "Current access key has expired. Please create a new one."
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
    }, [
        accessKeyExpiresAtInput,
        accessKeyOnchainExpiry,
        isNewAccessKey,
        scheduledValidBeforeInput,
        useAccessKey,
        useScheduledTx,
        validBefore,
    ])
    const accessKeyWindowError = getAccessKeyWindowError()
    const requiresAccessKeyExpiryInput = useAccessKey && (
        isNewAccessKey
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
        const matched = systemSupportedTokens.find(
            (token) => token.address.toLowerCase() === effectiveFeeTokenAddress.toLowerCase(),
        )
        return matched?.decimals ?? 6
    }, [effectiveFeeTokenAddress, systemSupportedTokens])
    const txSequenceCountForFeeBuffer = useMemo(() => {
        const sequences = new Set<number>()
        for (const item of executionItems) {
            if (typeof item.txSequence === "number" && item.txSequence > 0) {
                sequences.add(item.txSequence)
            }
        }
        return sequences.size
    }, [executionItems])
    const perTxFeeTokenBufferRaw = useMemo(
        () => (BigInt(10) ** BigInt(selectedFeeTokenDecimals)) / BigInt(2),
        [selectedFeeTokenDecimals],
    )
    const feeTokenBufferRaw = useMemo(
        () => perTxFeeTokenBufferRaw * BigInt(txSequenceCountForFeeBuffer),
        [perTxFeeTokenBufferRaw, txSequenceCountForFeeBuffer],
    )
    const runTokenAmountRaw = useMemo(
        () => executionItems.reduce((sum, item) => sum + BigInt(item.amount ?? "0"), BigInt(0)),
        [executionItems],
    )
    const isFeeTokenSameAsRunToken = effectiveFeeTokenAddress.toLowerCase() === normalizedRunTokenAddress.toLowerCase()
    const accessKeyTokenAmountRaw = isFeeTokenSameAsRunToken
        ? runTokenAmountRaw + feeTokenBufferRaw
        : runTokenAmountRaw
    const accessKeyFeeTokenAmountRaw = isFeeTokenSameAsRunToken ? null : feeTokenBufferRaw
    const needsAccessKeyFeeTokenLimitUpdate = useAccessKey
        && !isNewAccessKey
        && accessKeyFeeTokenAmountRaw !== null
        && accessKeyFeeTokenRemainingLimitRaw !== null
        && accessKeyFeeTokenRemainingLimitRaw < accessKeyFeeTokenAmountRaw
    const needsAccessKeyLimitUpdate = useAccessKey
        && !isNewAccessKey
        && (
            (accessKeyRemainingLimitRaw !== null && accessKeyRemainingLimitRaw < accessKeyTokenAmountRaw)
            || needsAccessKeyFeeTokenLimitUpdate
        )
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

        if (isAnyStepActive || isRefreshing) {
            return false
        }

        return !isFinalizing || isCloseEnabled
    }, [
        executingRunStatus,
        executingTransactionStatus,
        isRefreshing,
        isCloseEnabled,
        isFinalizing,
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
        setAccessKeyFeeTokenRemainingLimitRaw(null)
        setAccessKeyPreparationError(null)
        return record
    }, [])

    activeAccessKeyRecordRef.current = activeAccessKeyRecord

    const loadAccessKeyState = useCallback(async (
        accountAddress: Address,
        forceCreateNew = false,
        allowCreateNew = true,
    ) => {
        setIsPreparingAccessKey(true)
        setAccessKeyPreparationError(null)
        const publicClient = createPublicClient({
            chain,
            transport: http(),
        })

        try {
            const record = forceCreateNew ? null : await getLatestAccessKeyByAccountAddress(accountAddress)

            if (forceCreateNew && activeAccessKeyRecordRef.current) {
                await deleteAccessKeyPairFromIndexedDb(activeAccessKeyRecordRef.current.id)
            }

            if (!record) {
                if (!allowCreateNew) {
                    setActiveAccessKeyRecord(null)
                    setIsNewAccessKey(false)
                    setAccessKeyOnchainExpiry(null)
                    setAccessKeyRemainingLimitRaw(null)
                    setAccessKeyFeeTokenRemainingLimitRaw(null)
                    setAccessKeyPreparationError('Access key not found in IndexedDB')
                    return
                }
                await createReplacementAccessKey(accountAddress)
                return
            }

            setActiveAccessKeyRecord((current) => {
                if (
                    current?.id === record.id
                    && current.accessKeyAddress.toLowerCase() === record.accessKeyAddress.toLowerCase()
                ) {
                    return current
                }
                return record
            })

            const [keyInfo, remaining, feeTokenRemaining] = await Promise.all([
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
                isFeeTokenSameAsRunToken
                    ? Promise.resolve(BigInt(0))
                    : publicClient.readContract({
                        address: ACCOUNT_KEYCHAIN_PRECOMPILE,
                        abi: Abis.accountKeychain,
                        functionName: 'getRemainingLimit',
                        args: [accountAddress, record.accessKeyAddress as Address, effectiveFeeTokenAddress as Address],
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
                setAccessKeyFeeTokenRemainingLimitRaw(null)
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
                    setAccessKeyFeeTokenRemainingLimitRaw(null)
                    setAccessKeyPreparationError('Current access key is no longer valid')
                    return
                }
                await deleteAccessKeyPairFromIndexedDb(record.id)
                await createReplacementAccessKey(accountAddress)
                return
            }

            const remainingLimit = typeof remaining === 'bigint' ? remaining : BigInt(String(remaining))
            const feeTokenRemainingLimit = typeof feeTokenRemaining === 'bigint'
                ? feeTokenRemaining
                : BigInt(String(feeTokenRemaining))
            setIsNewAccessKey(false)
            setAccessKeyOnchainExpiry(expiry)
            setAccessKeyRemainingLimitRaw(parsed.enforceLimits ? remainingLimit : maxUint256)
            setAccessKeyFeeTokenRemainingLimitRaw(
                isFeeTokenSameAsRunToken
                    ? null
                    : (parsed.enforceLimits ? feeTokenRemainingLimit : maxUint256),
            )
            if (expiry > BigInt(0)) {
                setAccessKeyExpiresAtInput(formatUnixSecondsForInput(expiry))
            }
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Failed to prepare access key'
            const normalizedMessage = message.toLowerCase().includes('getremaininglimit')
                ? 'Failed to check access key limits. Please refresh and try again.'
                : message
            setAccessKeyPreparationError(normalizedMessage)
            setActiveAccessKeyRecord(null)
            setIsNewAccessKey(false)
            setAccessKeyOnchainExpiry(null)
            setAccessKeyRemainingLimitRaw(null)
            setAccessKeyFeeTokenRemainingLimitRaw(null)
        } finally {
            setIsPreparingAccessKey(false)
        }
    }, [
        chain,
        createReplacementAccessKey,
        effectiveFeeTokenAddress,
        formatUnixSecondsForInput,
        isFeeTokenSameAsRunToken,
        runTokenAddress,
    ])

    const clearFinalizingTimers = useCallback(() => {
        if (finalizingLockTimerRef.current) {
            clearTimeout(finalizingLockTimerRef.current)
            finalizingLockTimerRef.current = null
        }
        if (autoCloseTimerRef.current) {
            clearTimeout(autoCloseTimerRef.current)
            autoCloseTimerRef.current = null
        }
    }, [])

    const handleSuccessfulClose = useCallback(() => {
        clearFinalizingTimers()
        setIsFinalizing(false)
        setIsCloseEnabled(false)
        void refreshRun()
        onOpenChange(false)
    }, [clearFinalizingTimers, onOpenChange, refreshRun])

    const beginFinalizingCloseWindow = useCallback(() => {
        clearFinalizingTimers()
        setIsFinalizing(true)
        setIsCloseEnabled(false)

        finalizingLockTimerRef.current = setTimeout(() => {
            setIsCloseEnabled(true)
            setExecutionViewState((current) => ({
                ...current,
                txView: {
                    ...current.txView,
                    statusText: current.txView.mode === 'scheduled'
                        ? 'All scheduled transactions submitted successfully.'
                        : 'All transactions broadcasted successfully.',
                },
            }))
            finalizingLockTimerRef.current = null
        }, 3000)

        autoCloseTimerRef.current = setTimeout(() => {
            autoCloseTimerRef.current = null
            void handleSuccessfulClose()
        }, 6000)
    }, [clearFinalizingTimers, handleSuccessfulClose])

    const handleDialogOpenChange = useCallback((nextOpen: boolean) => {
        if (nextOpen) {
            onOpenChange(true)
            return
        }
        if (!canCloseModal) {
            return
        }
        void handleSuccessfulClose()
    }, [canCloseModal, handleSuccessfulClose, onOpenChange])

    const submitBroadcastedTxsInBackground = useCallback((entries: { txSequence: number; txHash: string }[]) => {
        void (async () => {
            for (let attempt = 0; attempt < 3; attempt += 1) {
                try {
                    const nextRun = await submitTxs(runId, { entries })
                    if (!hasPatchedRunAfterSubmitRef.current) {
                        patchRunRef.current(nextRun)
                        hasPatchedRunAfterSubmitRef.current = true
                    }
                    return
                } catch (error) {
                    if (attempt === 2) {
                        console.warn('Failed to submit tx hash in background:', error, entries)
                        return
                    }
                    await new Promise((resolve) => setTimeout(resolve, (attempt + 1) * 500))
                }
            }
        })()
    }, [runId])

    const handleStartExecution = useCallback(() => {
        const latestScheduledWindowError = getScheduledWindowError()
        const latestAccessKeyWindowError = getAccessKeyWindowError()
        const latestIsScheduleConfigInvalid = useScheduledTx && (
            !scheduledValidAfterInput
            || !scheduledValidBeforeInput
            || Boolean(latestScheduledWindowError)
        )
        const latestRequiresAccessKeyExpiryInput = useAccessKey && (
            isNewAccessKey
            || accessKeyOnchainExpiry === null
        )
        const latestIsAccessKeyConfigInvalid = useAccessKey && (
            isPreparingAccessKey
            || Boolean(accessKeyPreparationError)
            || !activeAccessKeyRecord
            || (latestRequiresAccessKeyExpiryInput && !accessKeyExpiresAtInput)
            || Boolean(latestAccessKeyWindowError)
        )

        if (!isItemsPreflightReady || latestIsScheduleConfigInvalid || latestIsAccessKeyConfigInvalid) {
            forceValidationRerender((value) => value + 1)
            return
        }
        console.info('[ExecuteWizardModal][debug][start-click-context]', {
            useScheduledTx,
            useAccessKey,
            useConcurrentTx,
            validAfter,
            validBefore,
        })
        hasPatchedRunAfterSubmitRef.current = false
        setIsOptionsExpanded(false)
        executeRunSubjectRef.current.next()
    }, [
        accessKeyExpiresAtInput,
        accessKeyOnchainExpiry,
        accessKeyPreparationError,
        activeAccessKeyRecord,
        forceValidationRerender,
        getAccessKeyWindowError,
        getScheduledWindowError,
        isItemsPreflightReady,
        isNewAccessKey,
        isPreparingAccessKey,
        scheduledValidAfterInput,
        scheduledValidBeforeInput,
        useAccessKey,
        useConcurrentTx,
        useScheduledTx,
        validAfter,
        validBefore,
    ])

    const handleRetryExecuteRun = useCallback(() => {
        hasPatchedRunAfterSubmitRef.current = false
        executeRunSubjectRef.current.next()
    }, [])

    const handleRetryExecutingTransaction = useCallback(() => {
        hasPatchedRunAfterSubmitRef.current = false
        failedSequencesRef.current = new Set()
        setExecutionViewState((current) => ({
            ...current,
            txView: reduceTransactionExecutionViewState(current.txView, {
                type: 'reset',
                mode: current.txView.mode,
                totalCount: current.txView.totalCount,
                broadcastedCount: current.txView.broadcastedCount,
                failedCount: 0,
            }),
        }))
        processTransactionsSubjectRef.current.next()
    }, [])

    const handleRefreshStatus = useCallback(async () => {
        setIsRefreshing(true)
        await refreshRun()
        setIsRefreshing(false)
    }, [refreshRun])

    const dispatchTransactionEvent = useCallback((event: TransactionExecutionEvent) => {
        const applySequencedDisplay = (txView: TransactionExecutionViewState): TransactionExecutionViewState => {
            const displaySequence = txView.sequenceOrder.find((txSequence) => {
                const state = txView.sequenceStates[txSequence]
                return state ? !state.completed : true
            })
            if (typeof displaySequence !== 'number') {
                return {
                    ...txView,
                    stage: 'idle',
                    statusText: null,
                    errorMessage: txView.status === ExecutionStepStatus.success ? null : txView.errorMessage,
                }
            }

            const displayState = txView.sequenceStates[displaySequence]
            if (!displayState) {
                return txView
            }

            return {
                ...txView,
                stage: displayState.stage,
                statusText: displayState.statusText,
                errorMessage: displayState.errorMessage,
            }
        }

        setExecutionViewState((current) => {
            if (event.type === 'reset') {
                const sequenceOrder = event.sequenceOrder ?? []
                const sequenceStates = Object.fromEntries(
                    sequenceOrder.map((txSequence) => [
                        txSequence,
                        {
                            stage: 'idle',
                            statusText: null,
                            errorMessage: null,
                            completed: false,
                        } satisfies SequenceDisplayState,
                    ]),
                ) as Record<number, SequenceDisplayState>
                return {
                    ...current,
                    txView: {
                        ...reduceTransactionExecutionViewState(current.txView, event),
                        sequenceOrder,
                        sequenceStates,
                    },
                }
            }

            if (event.type === 'stage' && typeof event.txSequence === 'number') {
                const previous = current.txView.sequenceStates[event.txSequence]
                const nextTxView = {
                    ...current.txView,
                    sequenceStates: {
                        ...current.txView.sequenceStates,
                        [event.txSequence]: {
                            stage: event.stage,
                            statusText: event.statusText,
                            errorMessage: previous?.errorMessage ?? null,
                            completed: previous?.completed ?? false,
                        },
                    },
                }
                return {
                    ...current,
                    txView: applySequencedDisplay({
                        ...nextTxView,
                        stage: event.stage,
                        statusText: event.statusText,
                    }),
                }
            }

            if (event.type === 'sequence-complete') {
                const previous = current.txView.sequenceStates[event.txSequence]
                return {
                    ...current,
                    txView: applySequencedDisplay({
                        ...current.txView,
                        sequenceStates: {
                            ...current.txView.sequenceStates,
                            [event.txSequence]: {
                                stage: previous?.stage ?? 'idle',
                                statusText: previous?.statusText ?? null,
                                errorMessage: previous?.errorMessage ?? null,
                                completed: true,
                            },
                        },
                    }),
                }
            }

            if (event.type === 'error' && typeof event.txSequence === 'number') {
                const previous = current.txView.sequenceStates[event.txSequence]
                const nextTxView = {
                    ...current.txView,
                    sequenceStates: {
                        ...current.txView.sequenceStates,
                        [event.txSequence]: {
                            stage: previous?.stage ?? 'idle',
                            statusText: previous?.statusText ?? null,
                            errorMessage: event.message,
                            completed: false,
                        },
                    },
                }
                return {
                    ...current,
                    txView: {
                        ...applySequencedDisplay({
                            ...nextTxView,
                            status: ExecutionStepStatus.failed,
                        }),
                        status: ExecutionStepStatus.failed,
                    },
                }
            }

            return {
                ...current,
                txView: reduceTransactionExecutionViewState(current.txView, event),
            }
        })
    }, [])

    const getDisplayErrorMessage = useCallback((error: unknown) => {
        const extractJsonMessage = (text: string) => {
            if (!text || text[0] !== "{") return null
            try {
                const parsed = JSON.parse(text) as { message?: unknown }
                return typeof parsed.message === "string" && parsed.message.trim()
                    ? parsed.message.trim()
                    : null
            } catch {
                return null
            }
        }

        const rawMessage = error instanceof Error ? error.message : 'Failed to process transactions'
        const normalized = rawMessage.replace(/\s+/g, ' ').trim()

        const detailsIndex = normalized.lastIndexOf('Details:')
        if (detailsIndex >= 0) {
            const details = normalized
                .slice(detailsIndex + 'Details:'.length)
                .split('Version:')[0]
                .trim()
            if (details) {
                const jsonMessage = extractJsonMessage(details)
                if (jsonMessage) return jsonMessage
                return details
            }
        }

        const cleaned = normalized
            .split('Request body:')[0]
            .split('URL:')[0]
            .trim()
        const jsonMessage = extractJsonMessage(cleaned)
        return jsonMessage ?? cleaned
    }, [])

    const formatTransactionStageError = useCallback((stage: TransactionExecutionStage, error: unknown) => {
        const message = getDisplayErrorMessage(error)
        if (stage === 'access-key-check') return `Failed while checking access key status. ${message}`
        if (stage === 'access-key-limit-update') return `Failed while updating access key limit. ${message}`
        if (stage === 'access-key-authorize') return `Failed while authorizing access key. ${message}`
        if (stage === 'scheduled-submit') return `Failed while submitting scheduled transactions. ${message}`
        if (stage === 'sign') return `Failed while signing transactions. ${message}`
        if (stage === 'broadcast') return `Failed while broadcasting transactions. ${message}`
        return message
    }, [getDisplayErrorMessage])

    formatTransactionStageErrorRef.current = formatTransactionStageError

    wizardContextRef.current = {
        runId,
        runIndex,
        runWalletAddress,
        runStatus,
        address,
        chain: chain as NonNullable<ReturnType<typeof useConnection>['chain']>,
        items: executionItems,
        activeAccessKeyRecord,
        useAccessKey,
        isNewAccessKey,
        needsAccessKeyLimitUpdate,
        accessKeyExpiresAtInput,
        accessKeyTokenAmountRaw,
        accessKeyFeeTokenAmountRaw,
        effectiveFeeTokenAddress,
        runTokenAddress,
        scheduled,
        validAfter,
        validBefore,
        useConcurrentTx,
        canUseCustomMetadataCapability,
        dispatchTransactionEvent,
        submitBroadcastedTxsInBackground,
    }

    const loadExecutionItemsPreflight = useCallback(async () => {
        setItemsPreflightStatus('loading')
        try {
            const nextItems = await fetchExecutionItems()
            setExecutionItems(nextItems)
            setItemsPreflightStatus('ready')
        } catch (error) {
            console.error('Failed to load execution items:', error)
            setExecutionItems([])
            setItemsPreflightStatus('failed')
        }
    }, [fetchExecutionItems])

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

    const handleUseConcurrentTxChange = useCallback((next: boolean) => {
        if (!next) {
            setUseConcurrentTx(false)
            return
        }

        if (!canUseConcurrentTxCapability) {
            return
        }

        setUseConcurrentTx(true)
    }, [canUseConcurrentTxCapability])

    const handleUseAccessKeyChange = useCallback((next: boolean) => {
        if (!next) {
            setUseAccessKey(false)
            setUseConcurrentTx(false)
            return
        }

        if (!canToggleUseAccessKey) {
            return
        }

        setUseAccessKey(true)
    }, [canToggleUseAccessKey])

    useEffect(() => {
        if (!address || !isConnected) {
            setActiveAccessKeyRecord(null)
            setIsNewAccessKey(false)
            setAccessKeyOnchainExpiry(null)
            setAccessKeyRemainingLimitRaw(null)
            setAccessKeyFeeTokenRemainingLimitRaw(null)
            setAccessKeyPreparationError(null)
            setUseAccessKey(false)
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
    }, [address, isConnected])

    useEffect(() => {
        if (!useAccessKey || !address || !isConnected) {
            return
        }

        void loadAccessKeyState(address as Address, false, true)
    }, [address, isConnected, loadAccessKeyState, useAccessKey])

    useEffect(() => {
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
    ])

    useEffect(() => {
        if (!canUseCustomFeeTokenCapability) {
            setUseCustomFeeToken(false)
        }
    }, [canUseCustomFeeTokenCapability])

    useEffect(() => {
        const exists = systemSupportedTokens.some(
            (token) => token.address.toLowerCase() === selectedCustomFeeTokenAddress.toLowerCase(),
        )
        if (!exists) {
            setSelectedCustomFeeTokenAddress(pathUsdAddress)
        }
    }, [pathUsdAddress, selectedCustomFeeTokenAddress, systemSupportedTokens])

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


        const executeRunSubscription = executeRunSubjectRef.current.pipe(
            exhaustMap(() => defer(async () => {

                const context = wizardContextRef.current
                if (!context) {
                    return false
                }
                console.info('[ExecuteWizardModal][debug][step1-context]', {
                    scheduled: context.scheduled,
                    useAccessKey: context.useAccessKey,
                    useConcurrentTx: context.useConcurrentTx,
                    validAfter: context.validAfter,
                    validBefore: context.validBefore,
                })
                const {
                    address,
                    runStatus,
                    runWalletAddress,
                    useAccessKey,
                    activeAccessKeyRecord,
                    runId,
                    effectiveFeeTokenAddress,
                    scheduled,
                    validAfter,
                    validBefore,
                    useConcurrentTx,
                    accessKeyExpiresAtInput,
                    accessKeyTokenAmountRaw,
                } = context
                const normalizedWalletAddress = address?.toLowerCase()
                setExecutionViewState({
                    ...initialWizardState,
                    isPaused: runStatus === PayrollRunStatus.EXECUTING,
                    phase: ExecuteWizardPhase.Executing,
                    executingRunStatus: ExecutionStepStatus.active,
                })

                if (!normalizedWalletAddress || normalizedWalletAddress !== runWalletAddress.toLowerCase()) {
                    setExecutionViewState((current) => ({
                        ...current,
                        executingRunStatus: ExecutionStepStatus.failed,
                        executingRunFailureReason: 'wallet_mismatch',
                    }))
                    return false
                }

                try {
                    let accessKeyAddress: string | undefined
                    if (useAccessKey) {
                        if (!activeAccessKeyRecord?.accessKeyAddress) {
                            throw new Error('Access key is not available for the connected wallet')
                        }
                        accessKeyAddress = activeAccessKeyRecord.accessKeyAddress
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

                    setExecutionViewState((current) => ({
                        ...current,
                        executingRunStatus: ExecutionStepStatus.success,
                        executingRunFailureReason: null,
                        executeRunErrorMessage: null,
                    }))
                    return true
                } catch (error) {
                    console.error('Failed to execute run:', error)
                    const message = (error as { message?: string })?.message
                    setExecutionViewState((current) => ({
                        ...current,
                        executingRunStatus: ExecutionStepStatus.failed,
                        executingRunFailureReason: null,
                        executeRunErrorMessage: message === 'The run is not in a valid state for this operation'
                            ? 'Run status changed. Please refresh and try again.'
                            : (message ?? null),
                    }))
                    return false
                }
            })),
            tap((didStart) => {
                if (didStart) {
                    processTransactionsSubjectRef.current.next()
                }
            }),
        ).subscribe()
        executeRunSubscriptionRef.current = executeRunSubscription

        let accessKeyRecord: StoredAccessKeyPair | null = null
        let accessKeyAccount: ReturnType<typeof Account.fromWebCryptoP256> | null = null
        let accessKeyReady = false
        let publicClient: ReturnType<typeof createPublicClient> | null = null

        const processTransactionsSubscription = processTransactionsSubjectRef.current.pipe(
            map(() => wizardContextRef.current),
            exhaustMap((source) => {
                if (!source?.address) {
                    source?.dispatchTransactionEvent({
                        type: 'error',
                        message: formatTransactionStageErrorRef.current('idle', new Error('wallet address not available')),
                    })
                    return of(null)
                }

                const context = source as WizardContext & { address: Address }
                console.info('[ExecuteWizardModal][debug][step2-context]', {
                    scheduled: context.scheduled,
                    useAccessKey: context.useAccessKey,
                    useConcurrentTx: context.useConcurrentTx,
                    validAfter: context.validAfter,
                    validBefore: context.validBefore,
                })
                accessKeyRecord = null
                accessKeyAccount = null
                accessKeyReady = false

                const groupedItems = new Map<number, Item[]>()
                for (const item of context.items) {
                    const sequenceItems = groupedItems.get(item.txSequence)
                    if (sequenceItems) sequenceItems.push(item)
                    else groupedItems.set(item.txSequence, [item])
                }

                const sequences = Array.from(groupedItems.keys()).sort((a, b) => a - b)
                const sequenceSlotByTxSequence = new Map<number, number>(
                    sequences.map((txSequence, index) => [txSequence, index + 1]),
                )
                const sequencesToProcess = context.scheduled
                    ? sequences
                    : sequences.filter((txSequence) => !broadcastedSequencesRef.current.has(txSequence))

                const toProcessRunTokenAmountRaw = sequencesToProcess.reduce((sum, txSequence) => {
                    const sequenceItems = groupedItems.get(txSequence) ?? []
                    const sequenceAmountRaw = sequenceItems.reduce(
                        (sequenceSum, item) => sequenceSum + BigInt(item.amount ?? "0"),
                        BigInt(0),
                    )
                    return sum + sequenceAmountRaw
                }, BigInt(0))
                const fullRunTokenAmountRaw = context.items.reduce(
                    (sum, item) => sum + BigInt(item.amount ?? "0"),
                    BigInt(0),
                )
                const isFeeTokenSameAsRunToken =
                    context.effectiveFeeTokenAddress.toLowerCase() === context.runTokenAddress.toLowerCase()
                const fullFeeTokenBufferRaw = isFeeTokenSameAsRunToken
                    ? context.accessKeyTokenAmountRaw > fullRunTokenAmountRaw
                        ? context.accessKeyTokenAmountRaw - fullRunTokenAmountRaw
                        : BigInt(0)
                    : context.accessKeyFeeTokenAmountRaw ?? BigInt(0)
                const perSequenceFeeTokenBufferRaw = sequences.length > 0
                    ? fullFeeTokenBufferRaw / BigInt(sequences.length)
                    : BigInt(0)
                const toProcessFeeTokenBufferRaw = perSequenceFeeTokenBufferRaw * BigInt(sequencesToProcess.length)
                const toProcessAccessKeyTokenAmountRaw = isFeeTokenSameAsRunToken
                    ? toProcessRunTokenAmountRaw + toProcessFeeTokenBufferRaw
                    : toProcessRunTokenAmountRaw
                const toProcessAccessKeyFeeTokenAmountRaw = isFeeTokenSameAsRunToken
                    ? BigInt(0)
                    : toProcessFeeTokenBufferRaw

                failedSequencesRef.current = new Set()
                context.dispatchTransactionEvent({
                    type: 'reset',
                    mode: context.scheduled ? 'scheduled' : 'direct',
                    totalCount: sequences.length,
                    broadcastedCount: broadcastedSequencesRef.current.size,
                    failedCount: 0,
                    sequenceOrder: sequencesToProcess,
                })

                if (sequencesToProcess.length === 0) {
                    context.dispatchTransactionEvent({
                        type: 'stage',
                        stage: context.scheduled ? 'scheduled-submit' : 'broadcast',
                        statusText: context.scheduled
                            ? 'Submitting to backend...'
                            : `${broadcastedSequencesRef.current.size} / ${sequences.length} broadcasted`,
                    })
                    context.dispatchTransactionEvent({
                        type: 'success',
                        statusText: 'Finalizing...',
                    })
                    return of(null)
                }

                if (sequences.length > Number(RESERVED_NONCE_KEYS_PER_RUN)) {
                    context.dispatchTransactionEvent({
                        type: 'error',
                        message: formatTransactionStageErrorRef.current(
                            'sign',
                            new Error('tx sequence count exceeds reserved nonce key range'),
                        ),
                    })
                    return of(null)
                }

                if (context.runIndex <= 0) {
                    context.dispatchTransactionEvent({
                        type: 'error',
                        message: formatTransactionStageErrorRef.current('idle', new Error('run index is invalid')),
                    })
                    return of(null)
                }

                publicClient = createPublicClient({
                    chain: context.chain,
                    transport: http(),
                })

                return from([{ sequencesToProcess }]).pipe(
                    // 0) 如果需要 access key，先阻塞完成检查、补额度和授权。
                    concatMap(async ({ sequencesToProcess }) => {
                        let currentStage: TransactionExecutionStage = 'access-key-check'
                        if (accessKeyReady || !context.useAccessKey) {
                            return from(sequencesToProcess)
                        }

                        context.dispatchTransactionEvent({
                            type: 'stage',
                            stage: currentStage,
                            statusText: 'Checking access key status...',
                        })
                        try {
                            const resolvedAccessKeyRecord = context.activeAccessKeyRecord
                                ?? await getLatestAccessKeyByAccountAddress(context.address)
                            if (!resolvedAccessKeyRecord?.keyPair || !resolvedAccessKeyRecord.accessKeyAddress) {
                                throw new Error('access key not found in IndexedDB')
                            }

                            if (!context.isNewAccessKey) {
                                const [runTokenRemaining, feeTokenRemaining] = await Promise.all([
                                    publicClient!.readContract({
                                        address: ACCOUNT_KEYCHAIN_PRECOMPILE,
                                        abi: Abis.accountKeychain,
                                        functionName: 'getRemainingLimit',
                                        args: [context.address, resolvedAccessKeyRecord.accessKeyAddress as Address, context.runTokenAddress],
                                    }),
                                    context.accessKeyFeeTokenAmountRaw !== null
                                        ? publicClient!.readContract({
                                            address: ACCOUNT_KEYCHAIN_PRECOMPILE,
                                            abi: Abis.accountKeychain,
                                            functionName: 'getRemainingLimit',
                                            args: [context.address, resolvedAccessKeyRecord.accessKeyAddress as Address, context.effectiveFeeTokenAddress],
                                        })
                                        : Promise.resolve(BigInt(0)),
                                ])

                                const runTokenRemainingRaw = typeof runTokenRemaining === 'bigint'
                                    ? runTokenRemaining
                                    : BigInt(String(runTokenRemaining))
                                const feeTokenRemainingRaw = typeof feeTokenRemaining === 'bigint'
                                    ? feeTokenRemaining
                                    : BigInt(String(feeTokenRemaining))
                                const limitUpdateCalls: Array<{ token: Address; amount: bigint }> = []

                                if (runTokenRemainingRaw < toProcessAccessKeyTokenAmountRaw) {
                                    limitUpdateCalls.push({
                                        token: context.runTokenAddress as Address,
                                        amount: toProcessAccessKeyTokenAmountRaw,
                                    })
                                }
                                if (
                                    toProcessAccessKeyFeeTokenAmountRaw > BigInt(0)
                                    && feeTokenRemainingRaw < toProcessAccessKeyFeeTokenAmountRaw
                                ) {
                                    limitUpdateCalls.push({
                                        token: context.effectiveFeeTokenAddress as Address,
                                        amount: toProcessAccessKeyFeeTokenAmountRaw,
                                    })
                                }

                                if (limitUpdateCalls.length == 0) {
                                    console.info('[ExecuteWizardModal1][debug][access-key-limit-update][planned]', {
                                        runId: context.runId,
                                        runTokenAddress: context.runTokenAddress,
                                        effectiveFeeTokenAddress: context.effectiveFeeTokenAddress,
                                        accessKeyTokenAmountRaw: toProcessAccessKeyTokenAmountRaw.toString(),
                                        accessKeyFeeTokenAmountRaw: toProcessAccessKeyFeeTokenAmountRaw.toString(),
                                        limitUpdateCalls: limitUpdateCalls.map((call) => ({
                                            token: call.token,
                                            amount: call.amount.toString(),
                                        })),
                                    })
                                }

                                if (limitUpdateCalls.length > 0) {
                                    currentStage = 'access-key-limit-update'
                                    context.dispatchTransactionEvent({
                                        type: 'stage',
                                        stage: currentStage,
                                        statusText: limitUpdateCalls.length === 1
                                            ? 'Signing 1 spending limit update...'
                                            : `Signing ${limitUpdateCalls.length} spending limit updates...`,
                                    })
                                    assertExecutionConnectionStillValid(
                                        context.runWalletAddress,
                                        context.chain.id,
                                    )
                                    console.info('[ExecuteWizardModal2][debug][access-key-limit-update][planned]', {
                                        runId: context.runId,
                                        runTokenAddress: context.runTokenAddress,
                                        effectiveFeeTokenAddress: context.effectiveFeeTokenAddress,
                                        accessKeyTokenAmountRaw: toProcessAccessKeyTokenAmountRaw.toString(),
                                        accessKeyFeeTokenAmountRaw: toProcessAccessKeyFeeTokenAmountRaw.toString(),
                                        limitUpdateCalls: limitUpdateCalls.map((call) => ({
                                            token: call.token,
                                            amount: call.amount.toString(),
                                        })),
                                    })

                                    for (const limitUpdate of limitUpdateCalls) {
                                        const updateLimitData = encodeFunctionData({
                                            abi: Abis.accountKeychain,
                                            functionName: 'updateSpendingLimit',
                                            args: [
                                                resolvedAccessKeyRecord.accessKeyAddress as Address,
                                                limitUpdate.token,
                                                limitUpdate.amount,
                                            ],
                                        })
                                        await sendTransactionSyncRef.current({
                                            calls: [{ to: ACCOUNT_KEYCHAIN_PRECOMPILE, data: updateLimitData }],
                                            feeToken: context.effectiveFeeTokenAddress,
                                        } as never)
                                    }
                                    await new Promise((resolve) => setTimeout(resolve, 2000))
                                    setAccessKeyRemainingLimitRaw(toProcessAccessKeyTokenAmountRaw)
                                }
                            }

                            if (context.isNewAccessKey) {
                                if (!context.accessKeyExpiresAtInput) {
                                    throw new Error('access key expiry is required')
                                }
                                currentStage = 'access-key-authorize'
                                context.dispatchTransactionEvent({
                                    type: 'stage',
                                    stage: currentStage,
                                    statusText: 'Authorizing access key...',
                                })
                                const accessKeyExpiry = BigInt(
                                    Math.floor(new Date(context.accessKeyExpiresAtInput).getTime() / 1000),
                                )
                                const authorizeKeyData = encodeFunctionData({
                                    abi: Abis.accountKeychain,
                                    functionName: 'authorizeKey',
                                    args: [
                                        resolvedAccessKeyRecord.accessKeyAddress as Address,
                                        1,
                                        accessKeyExpiry,
                                        true,
                                        [
                                            {
                                                token: context.runTokenAddress as Address,
                                                amount: toProcessAccessKeyTokenAmountRaw,
                                            },
                                            ...(toProcessAccessKeyFeeTokenAmountRaw > BigInt(0)
                                                ? [{
                                                    token: context.effectiveFeeTokenAddress as Address,
                                                    amount: toProcessAccessKeyFeeTokenAmountRaw,
                                                }]
                                                : []),
                                        ],
                                    ],
                                })
                                console.info('[ExecuteWizardModal][debug][access-key-authorize][planned]', {
                                    runId: context.runId,
                                    runTokenAddress: context.runTokenAddress,
                                    effectiveFeeTokenAddress: context.effectiveFeeTokenAddress,
                                    accessKeyTokenAmountRaw: toProcessAccessKeyTokenAmountRaw.toString(),
                                    accessKeyFeeTokenAmountRaw: toProcessAccessKeyFeeTokenAmountRaw.toString(),
                                })
                                assertExecutionConnectionStillValid(
                                    context.runWalletAddress,
                                    context.chain.id,
                                )
                                await sendTransactionSyncRef.current({
                                    calls: [{ to: ACCOUNT_KEYCHAIN_PRECOMPILE, data: authorizeKeyData }],
                                    feeToken: context.effectiveFeeTokenAddress,
                                } as never)
                                await new Promise((resolve) => setTimeout(resolve, 2000))
                                setIsNewAccessKey(false)
                                setAccessKeyOnchainExpiry(accessKeyExpiry)
                                setAccessKeyRemainingLimitRaw(toProcessAccessKeyTokenAmountRaw)
                            }

                            const resolvedAccessKeyAccount = Account.fromWebCryptoP256(
                                resolvedAccessKeyRecord.keyPair as Awaited<ReturnType<typeof WebCryptoP256.createKeyPair>>,
                                { access: context.address },
                            )
                            accessKeyRecord = resolvedAccessKeyRecord
                            accessKeyAccount = resolvedAccessKeyAccount
                            accessKeyReady = true
                            return from(sequencesToProcess)
                        } catch (error) {
                            throw createTransactionStageFailure(currentStage, error)
                        }
                    }),
                    concatMap((sequencesToProcess) => sequencesToProcess),
                    // 1) 把本轮待处理 sequence 展开成逐个分片的种子状态。
                    map((txSequence) => ({
                        context,
                        sequenceItems: groupedItems.get(txSequence) ?? [],
                        totalCount: sequences.length,
                        toProcessCount: sequencesToProcess.length,
                        publicClient: publicClient!,
                        txSequence,
                        sequenceSlot: sequenceSlotByTxSequence.get(txSequence),
                    })),
                    // 2) 为每个 sequence 构造基础 transfer calls 和 tx payload。
                    map((rawState): SequenceFlowState => {
                        const calls = rawState.sequenceItems
                            .map((item) => ({
                                tokenAddress: rawState.context.runTokenAddress as Address,
                                to: item.payeeAddress as Address,
                                amount: item.amount!,
                                memo: (
                                    rawState.context.canUseCustomMetadataCapability && item.reference
                                        ? toHex(item.reference, { size: 32 })
                                        : item.memo
                                )! as Hex,
                            }))
                            .map((call) =>
                                buildTransferWithMemoCall(rawState.context.runTokenAddress as Address, call),
                            )

                        if (
                            typeof rawState.sequenceSlot !== 'number'
                            || rawState.sequenceSlot <= 0
                            || rawState.sequenceSlot > Number(RESERVED_NONCE_KEYS_PER_RUN)
                        ) {
                            throw createTransactionStageFailure(
                                'sign',
                                new Error('tx sequence slot exceeds reserved nonce key range'),
                                rawState.txSequence,
                            )
                        }

                        const currentNonceKey = getRunSequenceNonceKey(context.runIndex, rawState.sequenceSlot)

                        return {
                            context: rawState.context,
                            totalCount: rawState.totalCount,
                            toProcessCount: rawState.toProcessCount,
                            publicClient: rawState.publicClient,
                            txSequence: rawState.txSequence,
                            sequenceSlot: rawState.sequenceSlot,
                            nonceKey: currentNonceKey,
                            txPayloadBase: {
                                calls,
                                feeToken: rawState.context.effectiveFeeTokenAddress,
                                nonceKey: currentNonceKey,
                            },
                        }
                    }),
                    // 3) 切到签名阶段，先为当前 sequence 获取最新 nonce。
                    tap((state: SequenceFlowState) => {
                        if (state.context.scheduled || state.context.useConcurrentTx) {
                            return
                        }
                        state.context.dispatchTransactionEvent({
                            type: 'stage',
                            txSequence: state.txSequence,
                            stage: 'sign',
                            statusText: `Processing tx ${state.sequenceSlot} of ${state.totalCount}`,
                        })
                    }),
                    // 4) scheduled/concurrent 的签名链在分片消费点一次性完成：getNonce -> prepare -> sign。
                    concatMap((state: SequenceFlowState) =>
                        defer(() =>
                            from((async (): Promise<SequenceFlowState> => {
                                if (!state.context.scheduled && !state.context.useConcurrentTx) {
                                    return state
                                }

                                const nonceValue = await Actions.nonce.getNonce(state.publicClient, {
                                    account: state.context.address,
                                    nonceKey: state.nonceKey,
                                }).catch((error: unknown) => {
                                    throw createTransactionStageFailure('sign', error, state.txSequence)
                                })
                                const nonce = BigInt(nonceValue)
                                const prepareNonce = Number(nonce)
                                if (!Number.isFinite(prepareNonce) || !Number.isInteger(prepareNonce)) {
                                    throw createTransactionStageFailure(
                                        'sign',
                                        new Error('invalid nonce value for transaction preparation'),
                                        state.txSequence,
                                    )
                                }

                                const preparedRequest = await prepareTransactionRequest(state.publicClient as never, {
                                    ...state.txPayloadBase,
                                    account: state.context.address,
                                    chain: state.context.chain,
                                    nonce: prepareNonce,
                                }).catch((error: unknown) => {
                                    throw createTransactionStageFailure('sign', error, state.txSequence)
                                })

                                if (preparedRequest.gas == null || preparedRequest.maxFeePerGas == null) {
                                    throw createTransactionStageFailure(
                                        'sign',
                                        new Error('prepared transaction missing gas or fee fields'),
                                        state.txSequence,
                                    )
                                }

                                const preparedSigningRequest = {
                                    ...preparedRequest,
                                    gas: (preparedRequest.gas * BigInt(3) + BigInt(1)) / BigInt(2),
                                    maxFeePerGas: preparedRequest.maxFeePerGas * BigInt(3),
                                }

                                state.context.dispatchTransactionEvent({
                                    type: 'sign-progress',
                                    current: state.sequenceSlot,
                                    total: state.totalCount,
                                })
                                await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

                                if (state.context.useAccessKey) {
                                    const currentAccessKeyAccount = accessKeyAccount
                                    if (!currentAccessKeyAccount) {
                                        throw createTransactionStageFailure(
                                            'sign',
                                            new Error('access key account not available'),
                                            state.txSequence,
                                        )
                                    }
                                    const serializedTransaction = await currentAccessKeyAccount
                                        .signTransaction({
                                            ...preparedSigningRequest,
                                            ...(typeof state.context.validAfter === 'number'
                                                ? { validAfter: state.context.validAfter }
                                                : {}),
                                            ...(typeof state.context.validBefore === 'number'
                                                ? { validBefore: state.context.validBefore }
                                                : {}),
                                        })
                                        .catch((error: unknown) => {
                                            throw createTransactionStageFailure('sign', error, state.txSequence)
                                        })
                                    return {
                                        ...state,
                                        nonce,
                                        prepareNonce,
                                        preparedSigningRequest,
                                        serializedTransaction: serializedTransaction as Hex,
                                        accessKeyRecord: accessKeyRecord ?? null,
                                    }
                                }

                                try {
                                    assertExecutionConnectionStillValid(
                                        state.context.runWalletAddress,
                                        state.context.chain.id,
                                    )
                                } catch (error) {
                                    throw createTransactionStageFailure('sign', error, state.txSequence)
                                }
                                const client = walletClientRef.current
                                if (!client) {
                                    throw createTransactionStageFailure('sign', new Error('wallet client is not connected'), state.txSequence)
                                }
                                const serializedTransaction = await client.signTransaction({
                                    ...state.txPayloadBase,
                                    nonce: prepareNonce,
                                    chain: state.context.chain,
                                    gas: preparedSigningRequest.gas,
                                    maxFeePerGas: preparedSigningRequest.maxFeePerGas,
                                    maxPriorityFeePerGas: preparedSigningRequest.maxPriorityFeePerGas,
                                    ...(typeof state.context.validAfter === 'number'
                                        ? { validAfter: state.context.validAfter }
                                        : {}),
                                    ...(typeof state.context.validBefore === 'number'
                                        ? { validBefore: state.context.validBefore }
                                        : {}),
                                }).catch((error: unknown) => {
                                    throw createTransactionStageFailure('sign', error, state.txSequence)
                                })
                                return {
                                    ...state,
                                    nonce,
                                    prepareNonce,
                                    preparedSigningRequest,
                                    serializedTransaction: serializedTransaction as Hex,
                                    accessKeyRecord: accessKeyRecord ?? null,
                                }
                            })()),
                        ),
                    ),
                    // 7) scheduled / concurrent 缓存 signed tx；direct+access key 串行则本地签名后直接广播。
                    concatMap((state: SequenceFlowState) => {
                        if (state.context.scheduled) {
                            const signedEntry: SignedEntry = {
                                txSequence: state.txSequence,
                                nonceKey: state.nonceKey,
                                nonce: state.nonce!,
                                serializedTransaction: state.serializedTransaction!,
                            }
                            return of({
                                context: state.context,
                                totalCount: state.totalCount,
                                publicClient: state.publicClient,
                                accessKeyRecord: state.accessKeyRecord ?? null,
                                signedEntry,
                            } satisfies BufferedExecutionResult)
                        }

                        if (state.context.useConcurrentTx) {
                            const signedEntry: SignedEntry = {
                                txSequence: state.txSequence,
                                nonceKey: state.nonceKey,
                                nonce: state.nonce!,
                                serializedTransaction: state.serializedTransaction!,
                            }
                            return of({
                                context: state.context,
                                totalCount: state.totalCount,
                                publicClient: state.publicClient,
                                accessKeyRecord: state.accessKeyRecord ?? null,
                                signedEntry,
                            } satisfies BufferedExecutionResult)
                        }

                        if (state.context.useAccessKey) {
                            const currentAccessKeyAccount = accessKeyAccount
                            if (!currentAccessKeyAccount) {
                                throw createTransactionStageFailure(
                                    'sign',
                                    new Error('access key account not available'),
                                    state.txSequence,
                                )
                            }

                            return from(
                                Actions.nonce.getNonce(state.publicClient, {
                                    account: state.context.address,
                                    nonceKey: state.nonceKey,
                                })
                                    .then((nonceValue) => {
                                        const prepareNonce = Number(BigInt(nonceValue))
                                        if (!Number.isFinite(prepareNonce) || !Number.isInteger(prepareNonce)) {
                                            throw new Error('invalid nonce value for transaction preparation')
                                        }
                                        return prepareTransactionRequest(state.publicClient as never, {
                                            ...state.txPayloadBase,
                                            account: state.context.address,
                                            chain: state.context.chain,
                                            nonce: prepareNonce,
                                        })
                                    })
                                    .then((preparedRequest) => {
                                        if (preparedRequest.gas == null || preparedRequest.maxFeePerGas == null) {
                                            throw new Error('prepared transaction missing gas or fee fields')
                                        }
                                        return currentAccessKeyAccount.signTransaction({
                                            ...preparedRequest,
                                            gas: (preparedRequest.gas * BigInt(3) + BigInt(1)) / BigInt(2),
                                        })
                                    })
                                    .catch((error: unknown) => {
                                        throw createTransactionStageFailure('sign', error, state.txSequence)
                                    })
                                    .then((serializedTransaction) => {
                                        state.context.dispatchTransactionEvent({
                                            type: 'stage',
                                            txSequence: state.txSequence,
                                            stage: 'broadcast',
                                            statusText: `Processing tx ${state.sequenceSlot} of ${state.totalCount}`,
                                        })

                                        return state.publicClient.sendRawTransaction({
                                            serializedTransaction: serializedTransaction as Hex,
                                        })
                                    })
                                    .then((txHash) => {
                                        const submittedEntry = { txSequence: state.txSequence, txHash: txHash as Hex }
                                        broadcastedSequencesRef.current.add(state.txSequence)
                                        state.context.dispatchTransactionEvent({
                                            type: 'broadcasted',
                                            count: broadcastedSequencesRef.current.size,
                                        })
                                        state.context.submitBroadcastedTxsInBackground([submittedEntry])
                                        state.context.dispatchTransactionEvent({
                                            type: 'sequence-complete',
                                            txSequence: state.txSequence,
                                        })
                                        return {
                                            context: state.context,
                                            totalCount: state.totalCount,
                                            publicClient: state.publicClient,
                                            accessKeyRecord: accessKeyRecord ?? null,
                                            directState: state,
                                        } satisfies BufferedExecutionResult
                                    })
                                    .catch((error: unknown) => {
                                        if (isTransactionStageFailure(error)) {
                                            throw error
                                        }
                                        throw createTransactionStageFailure('broadcast', error, state.txSequence)
                                    }),
                            )
                        }

                        state.context.dispatchTransactionEvent({
                            type: 'stage',
                            txSequence: state.txSequence,
                            stage: 'broadcast',
                            statusText: `Processing tx ${state.sequenceSlot} of ${state.totalCount}`,
                        })
                        try {
                            assertExecutionConnectionStillValid(
                                state.context.runWalletAddress,
                                state.context.chain.id,
                            )
                        } catch (error) {
                            throw createTransactionStageFailure('broadcast', error, state.txSequence)
                        }

                        console.info('[ExecuteWizardModal][direct-broadcast][start]', {
                            runId: state.context.runId,
                            txSequence: state.txSequence,
                            nonceKey: state.nonceKey.toString(),
                        })

                        return from(
                            Actions.nonce.getNonce(state.publicClient, {
                                account: state.context.address,
                                nonceKey: state.nonceKey,
                            })
                                .catch((error: unknown) => {
                                    throw createTransactionStageFailure('sign', error, state.txSequence)
                                })
                                .then((nonceValue) => {
                                    const prepareNonce = Number(BigInt(nonceValue))
                                    if (!Number.isFinite(prepareNonce) || !Number.isInteger(prepareNonce)) {
                                        throw new Error('invalid nonce value for transaction preparation')
                                    }
                                    return sendTransactionSyncRef.current({
                                        ...state.txPayloadBase,
                                        nonce: prepareNonce,
                                    } as never)
                                })
                                .then((receipt) => {
                                    const txHash = receipt.transactionHash as Hex
                                    const submittedEntry = { txSequence: state.txSequence, txHash }
                                    broadcastedSequencesRef.current.add(state.txSequence)
                                    state.context.dispatchTransactionEvent({
                                        type: 'broadcasted',
                                        count: broadcastedSequencesRef.current.size,
                                    })
                                    state.context.submitBroadcastedTxsInBackground([submittedEntry])
                                    state.context.dispatchTransactionEvent({
                                        type: 'sequence-complete',
                                        txSequence: state.txSequence,
                                    })
                                    return {
                                        context: state.context,
                                        totalCount: state.totalCount,
                                        publicClient: state.publicClient,
                                        accessKeyRecord: state.accessKeyRecord ?? null,
                                        directState: state,
                                    } satisfies BufferedExecutionResult
                                })
                                .catch((error: unknown) => {
                                    if (isTransactionStageFailure(error)) {
                                        throw error
                                    }
                                    throw createTransactionStageFailure('broadcast', error, state.txSequence)
                                }),
                        )
                    }),
                    // 8) 收集本轮所有分片结果，再做 scheduled/concurrent 的批处理收口。
                    bufferCount(sequencesToProcess.length),
                    concatMap((results: BufferedExecutionResult[]) => {
                        if (results.length === 0) {
                            return of(null)
                        }

                        const state = results[0]

                        if (state.context.scheduled) {
                            state.context.dispatchTransactionEvent({ type: 'clear-sequence-order' })
                            state.context.dispatchTransactionEvent({
                                type: 'stage',
                                stage: 'scheduled-submit',
                                statusText: 'Submitting to backend...',
                            })
                            console.info('[ExecuteWizardModal][submit-scheduled-tx][start]', {
                                runId: state.context.runId,
                                txSequencCount: results.length
                            })
                            state.context.dispatchTransactionEvent({
                                type: 'stage',
                                stage: 'scheduled-submit',
                                statusText: 'Submitting to backend...',
                            })
                            return from(
                                submitScheduledTxRequests(state.context.runId, {
                                    entries: results.map((result) => ({
                                        txSequence: result.signedEntry!.txSequence,
                                        nonceKey: result.signedEntry!.nonceKey.toString(),
                                        nonce: result.signedEntry!.nonce.toString(),
                                        validAfter: state.context.validAfter!,
                                        validBefore: state.context.validBefore!,
                                        serializedTransaction: result.signedEntry!.serializedTransaction,
                                        isAccessKeySignature: state.context.useAccessKey || undefined,
                                        accessKeyAddress: state.accessKeyRecord?.accessKeyAddress,
                                        isFeeToken: true,
                                        feeTokenAddress: state.context.effectiveFeeTokenAddress,
                                    })),
                                    concurrent: state.context.useConcurrentTx,
                                }).catch((error: unknown) => {
                                    throw createTransactionStageFailure('scheduled-submit', error)
                                })
                            ).pipe(
                                tap((nextRun) => {
                                    patchRunRef.current(nextRun)
                                    state.context.dispatchTransactionEvent({
                                        type: 'success',
                                        statusText: 'Finalizing...',
                                    })
                                }),
                            )
                        }

                        if (state.context.useConcurrentTx) {
                            state.context.dispatchTransactionEvent({ type: 'clear-sequence-order' })

                            const finalizeConcurrentResults = (
                                settledResults: PromiseSettledResult<SubmittedEntry>[],
                                txSequences: number[],
                            ) => {
                                const fulfilledEntries: SubmittedEntry[] = []
                                const failedEntries: { txSequence: number; reason: unknown }[] = []

                                settledResults.forEach((settledResult, index) => {
                                    if (settledResult.status === 'fulfilled') {
                                        fulfilledEntries.push(settledResult.value)
                                        broadcastedSequencesRef.current.add(settledResult.value.txSequence)
                                    } else {
                                        failedEntries.push({
                                            txSequence: txSequences[index]!,
                                            reason: settledResult.reason,
                                        })
                                    }
                                })

                                if (fulfilledEntries.length > 0) {
                                    state.context.dispatchTransactionEvent({
                                        type: 'broadcasted',
                                        count: broadcastedSequencesRef.current.size,
                                    })
                                    state.context.submitBroadcastedTxsInBackground(fulfilledEntries)
                                }

                                failedSequencesRef.current = new Set(
                                    failedEntries.map((result) => result.txSequence),
                                )
                                state.context.dispatchTransactionEvent({
                                    type: 'failed',
                                    count: failedSequencesRef.current.size,
                                })

                                if (failedSequencesRef.current.size > 0) {
                                    const firstFailure = failedEntries[0]?.reason
                                    if (isTransactionStageFailure(firstFailure)) {
                                        throw createTransactionStageFailure(
                                            firstFailure.stage,
                                            firstFailure.error,
                                        )
                                    }
                                    state.context.dispatchTransactionEvent({
                                        type: 'stage',
                                        stage: 'broadcast',
                                        statusText: `${broadcastedSequencesRef.current.size} / ${state.totalCount} broadcasted`,
                                    })
                                    throw createTransactionStageFailure(
                                        'broadcast',
                                        firstFailure ?? new Error('Some transactions failed to broadcast'),
                                    )
                                }

                                state.context.dispatchTransactionEvent({
                                    type: 'success',
                                    statusText: 'Finalizing...',
                                })
                                return settledResults
                            }

                            const signedEntries = results.map((result) => result.signedEntry).filter(Boolean) as SignedEntry[]
                            if (signedEntries.length !== results.length) {
                                throw createTransactionStageFailure(
                                    'sign',
                                    new Error('missing signed transaction for concurrent broadcast'),
                                )
                            }

                            console.info('[ExecuteWizardModal][concurrent-broadcast][start]', {
                                runId: state.context.runId,
                                txSequenceCount: signedEntries.length,
                                useAccessKey: state.context.useAccessKey,
                            })
                            state.context.dispatchTransactionEvent({
                                type: 'stage',
                                stage: 'broadcast',
                                statusText: `Broadcasting ${signedEntries.length} transactions...`,
                            })

                            return from(
                                Promise.allSettled(
                                    signedEntries.map(async (signedEntry): Promise<SubmittedEntry> => {
                                        const txHash = await state.publicClient
                                            .sendRawTransaction({
                                                serializedTransaction: signedEntry.serializedTransaction,
                                            })
                                            .catch((error: unknown) => {
                                                throw createTransactionStageFailure(
                                                    'broadcast',
                                                    error,
                                                    signedEntry.txSequence,
                                                )
                                            })
                                        return {
                                            txSequence: signedEntry.txSequence,
                                            txHash: txHash as Hex,
                                        }
                                    }),
                                ),
                            ).pipe(
                                map((settledResults) =>
                                    finalizeConcurrentResults(
                                        settledResults,
                                        signedEntries.map((entry) => entry.txSequence),
                                    )),
                            )
                        }

                        state.context.dispatchTransactionEvent({
                            type: 'success',
                            statusText: 'Finalizing...',
                        })
                        return of(results)
                    }),
                    catchError((error) => {
                        console.error('Failed to submit transaction:', error)
                        const resolvedStage = isTransactionStageFailure(error) ? error.stage : 'idle'
                        const resolvedError = isTransactionStageFailure(error) ? error.error : error
                        context.dispatchTransactionEvent({
                            type: 'error',
                            txSequence: isTransactionStageFailure(error) ? error.txSequence : undefined,
                            message: formatTransactionStageErrorRef.current(resolvedStage, resolvedError),
                        })
                        return of(null)
                    }),
                )
            }),
        ).subscribe()
        processTransactionsSubscriptionRef.current = processTransactionsSubscription

        return () => {
            executeRunSubscription.unsubscribe()
            processTransactionsSubscription.unsubscribe()
            executeRunSubscriptionRef.current = null
            processTransactionsSubscriptionRef.current = null
        }
    }, [])

    useEffect(() => {
        if (!open) {
            hasInitializedFreshRef.current = false
            runStatusSnapshotRef.current = null
            setItemsPreflightStatus('idle')
            setExecutionItems([])
            return
        }
        if (hasInitializedFreshRef.current) {
            return
        }

        hasInitializedFreshRef.current = true
        runStatusSnapshotRef.current = runStatus
        setTimeout(() => {
            const runStatusSnapshot = runStatusSnapshotRef.current ?? runStatus
            setExecutionViewState({
                ...initialWizardState,
                isPaused: runStatusSnapshot === PayrollRunStatus.EXECUTING,
            })
            setIsOptionsExpanded(true)
            setUseScheduledTx(false)
            setScheduledValidAfterInput("")
            setScheduledValidBeforeInput("")
            setUseConcurrentTx(false)
            setUseAccessKey(false)
            setAccessKeyExpiresAtInput("")
            setUseCustomFeeToken(defaultFeeTokenAddress.toLowerCase() !== normalizedRunTokenAddress)
            broadcastedSequencesRef.current = new Set()
            failedSequencesRef.current = new Set()
            setShowSendConfirm(false)
            clearFinalizingTimers()
            setIsFinalizing(false)
            setIsCloseEnabled(false)
            setItemsPreflightStatus('idle')
            setExecutionItems([])
            console.log('finished initialize')
        }, 0)
    }, [clearFinalizingTimers, defaultFeeTokenAddress, normalizedRunTokenAddress, open, runStatus])

    useEffect(() => {
        if (!open || phase !== ExecuteWizardPhase.Config) {
            return
        }
        if (itemsPreflightStatus !== 'idle') {
            return
        }
        void loadExecutionItemsPreflight()
    }, [itemsPreflightStatus, loadExecutionItemsPreflight, open, phase])

    useEffect(() => {
        if (!open || !allSuccess) {
            return
        }
        beginFinalizingCloseWindow()

        return () => {
            clearFinalizingTimers()
        }
    }, [allSuccess, beginFinalizingCloseWindow, clearFinalizingTimers, open])

    useEffect(() => {
        return () => {
            clearFinalizingTimers()
        }
    }, [clearFinalizingTimers])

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
                        onCheckedChange={handleUseConcurrentTxChange}
                        disabled={readOnly || !canUseConcurrentTxCapability}
                        aria-label="Toggle concurrent transactions"
                    />
                </div>
                <div className="flex items-center justify-between gap-4">
                    <div className="text-[11px] tempo-muted uppercase tracking-wider">Use Access Key</div>
                    <Switch
                        checked={useAccessKey}
                        onCheckedChange={handleUseAccessKeyChange}
                        disabled={readOnly || !canToggleUseAccessKey || isAccessKeyLoading}
                        aria-label="Toggle use access key"
                    />
                </div>
                {useAccessKey ? (
                    <div className="flex flex-col items-end gap-1 mb-1">
                        {!readOnly && !isNewAccessKey && activeAccessKeyRecord ? (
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
                        {!readOnly || accessKeyExpiresAtInput || isPreparingAccessKey ? (
                            <div className="w-[420px] grid grid-cols-[184px_220px] items-center justify-end gap-x-3">
                                <div className="text-[8px] text-right tempo-muted/80 uppercase tracking-[0.14em] tempo-mono whitespace-nowrap">Expire At</div>
                                <div className="w-[220px] flex justify-end">
                                    {isPreparingAccessKey ? (
                                        <div className="w-[220px] text-[11px] tempo-muted tempo-mono whitespace-nowrap text-right">
                                            Preparing access key...
                                        </div>
                                    ) : (
                                        readOnly
                                        || (!isNewAccessKey || useScheduledTx)
                                        || !canToggleUseAccessKey
                                    ) ? (
                                        <div className="w-[220px] text-[11px] text-foreground tempo-mono whitespace-nowrap text-right">
                                            {formatDateTimeInputDisplay(accessKeyExpiresAtInput)}
                                        </div>
                                    ) : (
                                        <Input
                                            type="datetime-local"
                                            value={accessKeyExpiresAtInput}
                                            onChange={(event) => setAccessKeyExpiresAtInput(event.target.value)}
                                            className="tempo-datetime-compact w-[144px] h-6 !text-[11px] md:!text-[11px] tempo-mono shadow-none bg-transparent border-0 rounded-none px-0 text-right focus-visible:ring-0 focus-visible:outline-none"
                                            min={nowDateTimeLocalInput}
                                        />
                                    )}
                                </div>
                            </div>
                        ) : null}
                        <div className="w-[420px] grid grid-cols-[184px_220px] items-center justify-end gap-x-3">
                            <div className="text-[8px] text-right tempo-muted/80 uppercase tracking-[0.14em] tempo-mono whitespace-nowrap">Token Amount  Spending Limits</div>
                            <div className="w-[220px] text-[11px] text-foreground tempo-mono whitespace-nowrap text-right">
                                {formatAccessKeyDisplayAmount(accessKeyTokenAmountRaw, runTokenDecimals)}
                                {isFeeTokenSameAsRunToken ? " (+0.5 fee/tx)" : ""}
                            </div>
                        </div>
                        {!isNewAccessKey && accessKeyRemainingLimitRaw !== null ? (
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
                        {!isNewAccessKey && accessKeyFeeTokenAmountRaw !== null && accessKeyFeeTokenRemainingLimitRaw !== null ? (
                            <div className="w-[420px] grid grid-cols-[184px_220px] items-center justify-end gap-x-3">
                                <div className="text-[8px] text-right tempo-muted/80 uppercase tracking-[0.14em] tempo-mono whitespace-nowrap">Current Fee Token Remaining Limit</div>
                                <div className="w-[220px] text-[11px] text-foreground tempo-mono whitespace-nowrap text-right">
                                    {formatAccessKeyDisplayAmount(accessKeyFeeTokenRemainingLimitRaw, selectedFeeTokenDecimals)}
                                </div>
                            </div>
                        ) : null}
                        {accessKeyWindowError ? (
                            <div className="w-full text-[10px] tempo-status-error text-right whitespace-nowrap">
                                {accessKeyWindowError}
                            </div>
                        ) : null}
                        {needsAccessKeyLimitUpdate ? (
                            <div className="w-full text-[10px] tempo-muted text-right whitespace-nowrap">
                                Current access key limit is insufficient. A limit update will be submitted before execution.
                            </div>
                        ) : null}
                        {accessKeyPreparationError ? (
                            <div className="w-full text-[10px] tempo-status-error text-right whitespace-nowrap">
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
                                                {systemSupportedTokens.find(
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
                                            {systemSupportedTokens.map((token) => {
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
                    <CardHeader className="px-6">
                        <CardTitle className="tempo-text-card-title">Execute Run</CardTitle>
                        <CardDescription className="tempo-text-body">
                            {phase === ExecuteWizardPhase.Config
                                ? isItemsPreflightLoading
                                    ? 'Preparing execution data...'
                                    : isItemsPreflightFailed
                                        ? 'Failed to load execution data.'
                                        : 'Complete each step to execute this run.'
                                : 'Complete each step to execute this run.'}
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="px-6 pt-6 tempo-t-border rounded-t-xl">
                        {phase === ExecuteWizardPhase.Config ? (
                            <div className="space-y-5">
                                {renderExecutionOptions(isItemsPreflightLoading || isItemsPreflightFailed, true)}
                            </div>
                        ) : (
                            <div>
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
                                    <div
                                        className={`grid transition-[grid-template-rows,opacity,transform,margin] duration-300 ease-out ${isOptionsExpanded
                                            ? 'grid-rows-[1fr] opacity-100 translate-y-0 mt-4'
                                            : 'grid-rows-[0fr] opacity-0 -translate-y-1 mt-0'
                                            }`}
                                    >
                                        <div className="min-h-0 overflow-hidden">
                                            {renderExecutionOptions(true, false)}
                                        </div>
                                    </div>
                                </div>
                                <div className="-mx-6 px-6 pt-6 tempo-t-border">
                                    {executionSteps.map((step, index) => {
                                        const status = getStepStatus(step.key)
                                        const isActive = status === ExecutionStepStatus.active
                                        const isSuccess = status === ExecutionStepStatus.success
                                        const isFailed = status === ExecutionStepStatus.failed
                                        const resolvedFailedMessage = step.key === ExecutionStepKeys.ExecutingRun
                                            && isFailed
                                            ? executingRunFailureReason === 'wallet_mismatch'
                                                ? `${step.failedMessage} Connected wallet does not match run wallet`
                                                : executeRunErrorMessage
                                                    ? `${step.failedMessage} ${executeRunErrorMessage}`
                                                    : step.failedMessage
                                            : step.key === ExecutionStepKeys.ExecutingTransaction
                                                && isFailed
                                                && executingTransactionErrorMessage
                                                ? executingTransactionErrorMessage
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
                                                            && processingTotalCount > 0
                                                            && !useConcurrentTx && (
                                                                <div className="text-[11px] tempo-muted tempo-mono">
                                                                    {processingBroadcastedCount} / {processingTotalCount} broadcasted
                                                                    {" · "}
                                                                    {Math.max(processingTotalCount - processingBroadcastedCount - processingFailedCount, 0)} pending
                                                                </div>
                                                            )}
                                                        {step.key === ExecutionStepKeys.ExecutingTransaction
                                                            && processingMode === 'direct'
                                                            && processingTotalCount > 0
                                                            && useConcurrentTx
                                                            && processingFailedCount > 0 && (
                                                                <div className="text-[11px] tempo-muted tempo-mono">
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
                                                        <Button onClick={handleRetryExecuteRun} disabled={isRefreshing || isActive} size="sm" className="tempo-btn-secondary cursor-pointer">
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
                                                                                setShowSendConfirm(false)
                                                                                processTransactionsSubjectRef.current.next()
                                                                            }}
                                                                            disabled={isRefreshing || isActive}
                                                                            size="sm"
                                                                            className="tempo-btn-primary cursor-pointer"
                                                                        >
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
                        <div className="flex w-full items-center justify-between gap-3">
                            <div className="min-h-[16px] text-[11px] tempo-status-error tempo-mono">
                                {phase === ExecuteWizardPhase.Config && isItemsPreflightFailed
                                    ? 'Failed to load execution items.'
                                    : null}
                            </div>
                            <div className="flex flex-row gap-2 justify-end">
                                {phase === ExecuteWizardPhase.Config && !isItemsPreflightFailed && (
                                    <Button
                                        onClick={handleStartExecution}
                                        disabled={
                                            connection.status !== 'connected'
                                            || !address
                                            || isRefreshing
                                            || !isItemsPreflightReady
                                            || isScheduleConfigInvalid
                                            || isAccessKeyConfigInvalid
                                        }
                                        size="sm"
                                        className="tempo-btn-primary cursor-pointer"
                                    >
                                        Start
                                    </Button>
                                )}
                                {phase === ExecuteWizardPhase.Config && isItemsPreflightFailed && (
                                    <Button
                                        variant="outline"
                                        onClick={() => {
                                            void loadExecutionItemsPreflight()
                                        }}
                                        disabled={isItemsPreflightLoading}
                                        size="sm"
                                        className="tempo-btn-secondary cursor-pointer"
                                    >
                                        Reload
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
                                        void handleSuccessfulClose()
                                    }}
                                    size="sm"
                                    className="tempo-btn-secondary cursor-pointer"
                                >
                                    Close
                                </Button>
                            </div>
                        </div>
                    </CardFooter>
                </Card>
            </DialogContent>
        </Dialog>
    )
}
