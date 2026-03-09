"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from "@/components/ui/dialog"
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { ChevronDown, ChevronRight } from "lucide-react"
import { Address, Hex, createPublicClient, encodeFunctionData, formatUnits, http, maxUint256, toHex } from "viem"
import { prepareTransactionRequest } from "viem/actions"
import { Abis, Account, Actions, WebCryptoP256 } from "viem/tempo"
import { useConnection, useSendTransactionSync, useWalletClient } from "wagmi"
import { Item, recoverRun, submitScheduledTxRequests, submitTxs, type RunTransactionSnapshot } from "@/lib/api/runs"
import type { Run } from "@/lib/api/runs"
import { buildTransferWithMemoCall, getRunSequenceNonceKey, RESERVED_NONCE_KEYS_PER_RUN } from "@/lib/chain/tempo"
import {
    deleteAccessKeyPairFromIndexedDb,
    getLatestAccessKeyByAccountAddress,
    saveAccessKeyPairToIndexedDb,
    type StoredAccessKeyPair,
} from "@/lib/access-key-storage"
import { useSupportedTokensStore } from "@/stores/use-supported-tokens-store"
import { useBillingStore } from "@/stores/use-billing-store"
import { Subject, Subscription, defer, from, of } from "rxjs"
import { bufferCount, catchError, concatMap, exhaustMap, map, mergeMap, tap } from "rxjs/operators"

const ACCOUNT_KEYCHAIN_PRECOMPILE = "0xaaaaaaaa00000000000000000000000000000000" as const

enum ExecutionStepStatus {
    active = 'active',
    success = 'success',
    failed = 'failed',
    pending = 'pending'
}

enum ResumePhase {
    Config = 'config',
    Executing = 'executing',
}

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

type TransactionExecutionStage =
    | 'idle'
    | 'access-key-check'
    | 'access-key-limit-update'
    | 'access-key-authorize'
    | 'sign'
    | 'scheduled-submit'
    | 'broadcast'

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

type ResumeSequenceAction = 'none' | 'wait' | 'sign-and-broadcast-now'

type ResumeAnalysis = {
    confirmedCount: number
    waitingCount: number
    readyCount: number
    actions: Map<number, ResumeSequenceAction>
}

type WizardContext = {
    address?: Address
    chain: NonNullable<ReturnType<typeof useConnection>['chain']>
    runId: string
    runIndex: number
    runWalletAddress: Address
    runTokenAddress: Address
    effectiveFeeTokenAddress: Address
    normalizedRunTokenAddress: Address
    feeTokenBufferRaw: bigint
    items: Item[]
    useAccessKey: boolean
    isNewAccessKey: boolean
    accessKeyExpiresAtInput: string
    activeAccessKeyRecord: StoredAccessKeyPair | null
    scheduled: boolean
    validAfter?: number
    validBefore?: number
    useConcurrentTx: boolean
    canUseCustomMetadataCapability: boolean
    dispatchTransactionEvent: (event: TransactionExecutionEvent) => void
    refreshRun: () => Promise<void>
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
    processSlot: number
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

function toSortedRecoverEntries(entryMap: Map<number, Hex>): { txSequence: number; txHash: string }[] {
    return Array.from(entryMap.entries())
        .sort(([left], [right]) => left - right)
        .map(([txSequence, txHash]) => ({ txSequence, txHash }))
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

export type ExecuteResumeModalProps = {
    open: boolean
    onOpenChange: (open: boolean) => void
    runId: string
    runIndex: number
    isRecoverMode: boolean
    runMetadata?: Record<string, unknown> | null
    runWalletAddress: Address
    runFeeTokenAddress?: Address | null
    runTokenAddress: Address
    runTokenDecimals: number
    runTransactionSnapshots?: Array<{
        txSequence: number
        txHash: string | null
        status: 'submitted' | 'confirmed' | 'failed' | null
        latestScheduledTxRequestStatus: 'pending' | 'submitted' | 'failed' | null
    }>
    fetchExecutionItems: () => Promise<Item[]>
    refreshRun: () => Promise<void>
    patchRun: (run: Run) => void
}

export function ExecuteResumeModal({
    open,
    onOpenChange,
    runId,
    runIndex,
    isRecoverMode,
    runMetadata,
    runWalletAddress,
    runFeeTokenAddress,
    runTokenAddress,
    runTokenDecimals,
    runTransactionSnapshots,
    fetchExecutionItems,
    refreshRun,
    patchRun,
}: ExecuteResumeModalProps) {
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
    const effectiveFeeTokenAddress = (
        runFeeTokenAddress?.toLowerCase() as Address | undefined
    ) ?? normalizedRunTokenAddress
    const [phase, setPhase] = useState<ResumePhase>(ResumePhase.Config)
    const [isOptionsExpanded, setIsOptionsExpanded] = useState(true)
    const [executionItems, setExecutionItems] = useState<Item[]>([])
    const [itemsPreflightStatus, setItemsPreflightStatus] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle')
    const [txView, setTxView] = useState<TransactionExecutionViewState>(initialTransactionExecutionViewState)
    const [isRefreshing, setIsRefreshing] = useState(false)
    const [pendingAutoCloseAfterRefresh, setPendingAutoCloseAfterRefresh] = useState(false)
    const finalizingLockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const autoCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const [isFinalizing, setIsFinalizing] = useState(false)
    const [isCloseEnabled, setIsCloseEnabled] = useState(false)
    const [isSubmittingPendingRecovery, setIsSubmittingPendingRecovery] = useState(false)
    const [isForceClosingAfterRecovery, setIsForceClosingAfterRecovery] = useState(false)
    const [isRecoverRetryOnlyMode, setIsRecoverRetryOnlyMode] = useState(false)
    const [pendingRecoverCount, setPendingRecoverCount] = useState(0)
    const [accessKeyExpiresAtInput, setAccessKeyExpiresAtInput] = useState("")
    const [isPreparingAccessKey, setIsPreparingAccessKey] = useState(false)
    const [activeAccessKeyRecord, setActiveAccessKeyRecord] = useState<StoredAccessKeyPair | null>(null)
    const [isNewAccessKey, setIsNewAccessKey] = useState(false)
    const [accessKeyOnchainExpiry, setAccessKeyOnchainExpiry] = useState<bigint | null>(null)
    const [accessKeyRemainingLimitRaw, setAccessKeyRemainingLimitRaw] = useState<bigint | null>(null)
    const [accessKeyFeeTokenRemainingLimitRaw, setAccessKeyFeeTokenRemainingLimitRaw] = useState<bigint | null>(null)
    const [accessKeyPreparationError, setAccessKeyPreparationError] = useState<string | null>(null)
    const broadcastedSequencesRef = useRef<Set<number>>(new Set())
    const failedSequencesRef = useRef<Set<number>>(new Set())
    const recoverPendingEntriesRef = useRef<Map<number, Hex>>(new Map())
    const processTransactionsSubjectRef = useRef(new Subject<void>())
    const processTransactionsSubscriptionRef = useRef<Subscription | null>(null)
    const wizardContextRef = useRef<WizardContext | null>(null)
    const lastKnownRunTransactionSnapshotsRef = useRef<RunTransactionSnapshot[] | null>(
        runTransactionSnapshots ? [...runTransactionSnapshots] : null,
    )
    const roundRunTransactionSnapshotsRef = useRef<RunTransactionSnapshot[] | null>(
        runTransactionSnapshots ? [...runTransactionSnapshots] : null,
    )
    const roundReadySequencesRef = useRef<number[] | null>(null)
    const patchRunRef = useRef(patchRun)
    const hasPatchedRunAfterSubmitRef = useRef(false)
    const formatTransactionStageErrorRef = useRef<(stage: TransactionExecutionStage, error: unknown) => string>(
        (_stage, error) => (error instanceof Error ? error.message : 'Please retry.'),
    )
    const activeAccessKeyRecordRef = useRef<StoredAccessKeyPair | null>(null)

    const metadata = useMemo(() => (
        (runMetadata ?? {}) as {
            scheduled?: { enabled?: boolean; validAfter?: number; validBefore?: number }
            concurrent?: { enabled?: boolean }
            accessKey?: { enabled?: boolean; expiresAt?: number; validBefore?: number; expiry?: number }
        }
    ), [runMetadata])
    const hasScheduledOption = useMemo(
        () => Object.prototype.hasOwnProperty.call(runMetadata ?? {}, 'scheduled'),
        [runMetadata],
    )
    const hasConcurrentOption = useMemo(
        () => Object.prototype.hasOwnProperty.call(runMetadata ?? {}, 'concurrent'),
        [runMetadata],
    )
    const hasAccessKeyOption = useMemo(
        () => Object.prototype.hasOwnProperty.call(runMetadata ?? {}, 'accessKey'),
        [runMetadata],
    )
    const useConcurrentTx = metadata.concurrent?.enabled === true
    const useAccessKey = metadata.accessKey?.enabled === true
    const accessKeyExpireAt = metadata.accessKey?.expiresAt
        ?? metadata.accessKey?.validBefore
        ?? metadata.accessKey?.expiry
        ?? metadata.scheduled?.validBefore
    const useCustomFeeToken = effectiveFeeTokenAddress.toLowerCase() !== normalizedRunTokenAddress.toLowerCase()
    const canUseCustomMetadataCapability = Boolean(billingSnapshot?.capabilities?.["advanced:custom_metadata"])
    const systemSupportedTokens = useMemo(
        () => supportedTokens.filter((token) => token.isSystem && token.chainId === chainId),
        [chainId, supportedTokens],
    )
    const effectiveFeeTokenLabel = useMemo(
        () =>
            systemSupportedTokens.find(
                (token) => token.address.toLowerCase() === effectiveFeeTokenAddress.toLowerCase(),
            )?.symbol ?? effectiveFeeTokenAddress,
        [effectiveFeeTokenAddress, systemSupportedTokens],
    )
    const selectedFeeTokenDecimals = useMemo(() => {
        const matched = systemSupportedTokens.find(
            (token) => token.address.toLowerCase() === effectiveFeeTokenAddress.toLowerCase(),
        )
        return matched?.decimals ?? runTokenDecimals
    }, [effectiveFeeTokenAddress, runTokenDecimals, systemSupportedTokens])
    const isFeeTokenSameAsRunToken = useMemo(
        () => effectiveFeeTokenAddress.toLowerCase() === normalizedRunTokenAddress.toLowerCase(),
        [effectiveFeeTokenAddress, normalizedRunTokenAddress],
    )
    const totalSequenceCount = useMemo(
        () => new Set(executionItems.map((item) => item.txSequence)).size,
        [executionItems],
    )
    const runTokenAmountRaw = useMemo(
        () => executionItems.reduce((sum, item) => sum + BigInt(item.amount ?? "0"), BigInt(0)),
        [executionItems],
    )
    const perTxFeeTokenBufferRaw = useMemo(
        () => (BigInt(10) ** BigInt(selectedFeeTokenDecimals)) / BigInt(2),
        [selectedFeeTokenDecimals],
    )
    const totalFeeTokenBufferRaw = useMemo(
        () => perTxFeeTokenBufferRaw * BigInt(totalSequenceCount),
        [perTxFeeTokenBufferRaw, totalSequenceCount],
    )
    const accessKeyTokenAmountDisplayRaw = useMemo(
        () => (isFeeTokenSameAsRunToken ? runTokenAmountRaw + totalFeeTokenBufferRaw : runTokenAmountRaw),
        [isFeeTokenSameAsRunToken, runTokenAmountRaw, totalFeeTokenBufferRaw],
    )
    const accessKeyFeeTokenAmountDisplayRaw = useMemo(
        () => (isFeeTokenSameAsRunToken ? null : totalFeeTokenBufferRaw),
        [isFeeTokenSameAsRunToken, totalFeeTokenBufferRaw],
    )
    const feeTokenBufferRaw = useMemo(
        () => perTxFeeTokenBufferRaw,
        [perTxFeeTokenBufferRaw],
    )
    const isItemsPreflightLoading = itemsPreflightStatus === 'loading'
    const isItemsPreflightReady = itemsPreflightStatus === 'ready'
    const isItemsPreflightFailed = itemsPreflightStatus === 'failed'
    const nowDateTimeLocalInput = (() => {
        const now = new Date()
        return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
            .toISOString()
            .slice(0, 16)
    })()
    const formatDateTimeInputDisplay = useCallback((value: string) => {
        if (!value) return "Not set"
        return value.replace("T", " ").replace(/-/g, "/")
    }, [])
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
            if (!metadata.scheduled?.enabled || typeof metadata.scheduled?.validBefore !== 'number') {
                return null
            }
            return BigInt(metadata.scheduled.validBefore) <= accessKeyOnchainExpiry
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
        if (!metadata.scheduled?.enabled || typeof metadata.scheduled?.validBefore !== 'number') return null
        const scheduledEndMs = metadata.scheduled.validBefore * 1000
        return accessKeyEndMs >= scheduledEndMs
            ? null
            : "Access key expiry must be at or after the scheduled expiry."
    }, [
        accessKeyExpiresAtInput,
        accessKeyOnchainExpiry,
        isNewAccessKey,
        metadata.scheduled?.enabled,
        metadata.scheduled?.validBefore,
        useAccessKey,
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

    const computeResumeAnalysis = useCallback(
        (snapshotsInput?: RunTransactionSnapshot[] | null): ResumeAnalysis | null => {
            const snapshots = snapshotsInput ?? runTransactionSnapshots
            if (!snapshots) {
                return null
            }

            const isScheduledRun = metadata.scheduled?.enabled === true
            let confirmedCount = 0
            let waitingCount = 0
            let readyCount = 0
            const actions = new Map<number, ResumeSequenceAction>()

            for (const snapshot of snapshots) {
                const { txSequence, status: chainStatus, latestScheduledTxRequestStatus: reqStatus } = snapshot
                let action: ResumeSequenceAction = 'none'

                if (chainStatus === 'confirmed') {
                    confirmedCount += 1
                } else if (chainStatus === 'submitted') {
                    action = 'wait'
                    waitingCount += 1
                } else if (chainStatus === 'failed') {
                    action = 'sign-and-broadcast-now'
                    readyCount += 1
                } else if (isScheduledRun) {
                    if (reqStatus === 'failed' || reqStatus === null) {
                        action = 'sign-and-broadcast-now'
                        readyCount += 1
                    } else if (reqStatus === 'pending' || reqStatus === 'submitted') {
                        action = 'wait'
                        waitingCount += 1
                    } else {
                        action = 'wait'
                        waitingCount += 1
                    }
                } else {
                    action = 'sign-and-broadcast-now'
                    readyCount += 1
                }

                actions.set(txSequence, action)
            }

            return {
                confirmedCount,
                waitingCount,
                readyCount,
                actions,
            }
        },
        [metadata.scheduled?.enabled, runTransactionSnapshots],
    )

    const resumeAnalysis = useMemo(
        () => computeResumeAnalysis(),
        [computeResumeAnalysis],
    )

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

    const dispatchTransactionEvent = useCallback((event: TransactionExecutionEvent) => {
        const applySequencedDisplay = (nextTxView: TransactionExecutionViewState): TransactionExecutionViewState => {
            const displaySequence = nextTxView.sequenceOrder.find((txSequence) => {
                const state = nextTxView.sequenceStates[txSequence]
                return state ? !state.completed : true
            })

            if (typeof displaySequence !== 'number') {
                return {
                    ...nextTxView,
                    stage: 'idle',
                    statusText: null,
                    errorMessage: nextTxView.status === ExecutionStepStatus.success ? null : nextTxView.errorMessage,
                }
            }

            const displayState = nextTxView.sequenceStates[displaySequence]
            if (!displayState) {
                return nextTxView
            }

            return {
                ...nextTxView,
                stage: displayState.stage,
                statusText: displayState.statusText,
                errorMessage: displayState.errorMessage,
            }
        }

        setTxView((current) => {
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
                    ...reduceTransactionExecutionViewState(current, event),
                    sequenceOrder,
                    sequenceStates,
                }
            }

            if (event.type === 'stage' && typeof event.txSequence === 'number') {
                const previous = current.sequenceStates[event.txSequence]
                const nextTxView = {
                    ...current,
                    sequenceStates: {
                        ...current.sequenceStates,
                        [event.txSequence]: {
                            stage: event.stage,
                            statusText: event.statusText,
                            errorMessage: previous?.errorMessage ?? null,
                            completed: previous?.completed ?? false,
                        },
                    },
                }

                return applySequencedDisplay({
                    ...nextTxView,
                    stage: event.stage,
                    statusText: event.statusText,
                })
            }

            if (event.type === 'sequence-complete') {
                const previous = current.sequenceStates[event.txSequence]
                return applySequencedDisplay({
                    ...current,
                    sequenceStates: {
                        ...current.sequenceStates,
                        [event.txSequence]: {
                            stage: previous?.stage ?? 'idle',
                            statusText: previous?.statusText ?? null,
                            errorMessage: previous?.errorMessage ?? null,
                            completed: true,
                        },
                    },
                })
            }

            if (event.type === 'error' && typeof event.txSequence === 'number') {
                const previous = current.sequenceStates[event.txSequence]
                const nextTxView = {
                    ...current,
                    sequenceStates: {
                        ...current.sequenceStates,
                        [event.txSequence]: {
                            stage: previous?.stage ?? 'idle',
                            statusText: previous?.statusText ?? null,
                            errorMessage: event.message,
                            completed: false,
                        },
                    },
                }

                return {
                    ...applySequencedDisplay({
                        ...nextTxView,
                        status: ExecutionStepStatus.failed,
                    }),
                    status: ExecutionStepStatus.failed,
                }
            }

            return reduceTransactionExecutionViewState(current, event)
        })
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

    const canCloseModal = useMemo(
        () => {
            if (txView.status === ExecutionStepStatus.active || isRefreshing) {
                return false
            }
            if (isSubmittingPendingRecovery || isForceClosingAfterRecovery) {
                return false
            }
            if (isRecoverMode && pendingRecoverCount > 0) {
                return false
            }
            return !isFinalizing || isCloseEnabled
        },
        [isCloseEnabled, isFinalizing, isForceClosingAfterRecovery, isRecoverMode, isRefreshing, isSubmittingPendingRecovery, pendingRecoverCount, txView.status],
    )
    const allSuccess = txView.status === ExecutionStepStatus.success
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

    formatTransactionStageErrorRef.current = formatTransactionStageError
    activeAccessKeyRecordRef.current = activeAccessKeyRecord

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

    useEffect(() => {
        if (runTransactionSnapshots) {
            lastKnownRunTransactionSnapshotsRef.current = [...runTransactionSnapshots]
        }
    }, [runTransactionSnapshots])

    const formatOptionalTimestamp = useCallback((value?: number) => {
        if (typeof value !== 'number' || value <= 0) {
            return 'Not set'
        }

        return new Date(value * 1000).toLocaleString()
    }, [])

    const formatAccessKeyDisplayAmount = useCallback((raw: bigint, decimals: number) => {
        const value = formatUnits(raw, decimals)
        if (!value.includes('.')) return value
        return value.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '')
    }, [])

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
        setIsSubmittingPendingRecovery(false)
        setIsForceClosingAfterRecovery(false)
        setIsRecoverRetryOnlyMode(false)
        void refreshRun()
        onOpenChange(false)
    }, [clearFinalizingTimers, onOpenChange, refreshRun])

    const submitPendingRecoveryAndClose = useCallback(() => {
        if (!isRecoverMode || isSubmittingPendingRecovery) {
            return
        }

        const pendingRecoverEntries = toSortedRecoverEntries(recoverPendingEntriesRef.current)
        if (pendingRecoverEntries.length === 0) {
            void handleSuccessfulClose()
            return
        }

        setIsRecoverRetryOnlyMode(true)
        setIsSubmittingPendingRecovery(true)
        setTxView((current) => ({
            ...current,
            status: ExecutionStepStatus.active,
            stage: 'broadcast',
            statusText: `Finalizing pending recovery (${pendingRecoverEntries.length} transactions)...`,
            errorMessage: null,
        }))

        void recoverRun(runId, { entries: pendingRecoverEntries })
            .then((nextRun) => {
                patchRunRef.current(nextRun)
                pendingRecoverEntries.forEach((entry) => {
                    recoverPendingEntriesRef.current.delete(entry.txSequence)
                })
                setPendingRecoverCount(recoverPendingEntriesRef.current.size)
                setIsSubmittingPendingRecovery(false)
                setIsForceClosingAfterRecovery(true)
                setTxView((current) => ({
                    ...current,
                    status: ExecutionStepStatus.success,
                    statusText: 'Recovery submitted successfully. Closing in 3s...',
                    errorMessage: null,
                }))

                if (autoCloseTimerRef.current) {
                    clearTimeout(autoCloseTimerRef.current)
                }
                autoCloseTimerRef.current = setTimeout(() => {
                    autoCloseTimerRef.current = null
                    void handleSuccessfulClose()
                }, 3000)
            })
            .catch(() => {
                setIsSubmittingPendingRecovery(false)
                setIsForceClosingAfterRecovery(false)
                setTxView((current) => ({
                    ...current,
                    status: ExecutionStepStatus.failed,
                    stage: 'broadcast',
                    statusText: null,
                    errorMessage: 'Failed while submitting recovery. Please retry.',
                }))
            })
    }, [handleSuccessfulClose, isRecoverMode, isSubmittingPendingRecovery, runId])

    const beginFinalizingCloseWindow = useCallback(() => {
        clearFinalizingTimers()
        setIsFinalizing(true)
        setIsCloseEnabled(false)

        finalizingLockTimerRef.current = setTimeout(() => {
            setIsCloseEnabled(true)
            setTxView((current) => ({
                ...current,
                statusText: current.mode === 'scheduled'
                    ? 'All scheduled transactions submitted successfully.'
                    : 'All transactions broadcasted successfully.',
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
        if (isRecoverMode && recoverPendingEntriesRef.current.size > 0) {
            if (txView.status === ExecutionStepStatus.active || isSubmittingPendingRecovery) {
                return
            }
            submitPendingRecoveryAndClose()
            return
        }
        if (!canCloseModal) {
            return
        }
        void handleSuccessfulClose()
    }, [canCloseModal, handleSuccessfulClose, isRecoverMode, isSubmittingPendingRecovery, onOpenChange, submitPendingRecoveryAndClose, txView.status])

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

    wizardContextRef.current = {
        address: address as Address | undefined,
        chain: chain as NonNullable<ReturnType<typeof useConnection>['chain']>,
        runId,
        runIndex,
        runWalletAddress,
        runTokenAddress,
        effectiveFeeTokenAddress,
        normalizedRunTokenAddress,
        feeTokenBufferRaw,
        items: executionItems,
        useAccessKey,
        isNewAccessKey,
        accessKeyExpiresAtInput,
        activeAccessKeyRecord,
        scheduled: metadata.scheduled?.enabled === true,
        validAfter: metadata.scheduled?.validAfter,
        validBefore: metadata.scheduled?.validBefore,
        useConcurrentTx,
        canUseCustomMetadataCapability,
        dispatchTransactionEvent,
        refreshRun,
        submitBroadcastedTxsInBackground,
    }

    const handleStartExecution = useCallback(() => {
        if (!isItemsPreflightReady) {
            return
        }
        setIsOptionsExpanded(false)
        roundReadySequencesRef.current = null
        roundRunTransactionSnapshotsRef.current = lastKnownRunTransactionSnapshotsRef.current
            ? [...lastKnownRunTransactionSnapshotsRef.current]
            : null
        hasPatchedRunAfterSubmitRef.current = false
        setPhase(ResumePhase.Executing)
        processTransactionsSubjectRef.current.next()
    }, [isItemsPreflightReady])

    const handleRetryExecutingTransaction = useCallback(() => {
        hasPatchedRunAfterSubmitRef.current = false
        failedSequencesRef.current = new Set()
        setTxView((current) => reduceTransactionExecutionViewState(current, {
            type: 'reset',
            mode: current.mode,
            totalCount: current.totalCount,
            broadcastedCount: current.broadcastedCount,
            failedCount: 0,
        }))
        processTransactionsSubjectRef.current.next()
    }, [])

    const handleRefreshStatus = useCallback(async () => {
        setPendingAutoCloseAfterRefresh(true)
        setIsRefreshing(true)
        await refreshRun()
        setIsRefreshing(false)
    }, [refreshRun])

    useEffect(() => {
        if (!pendingAutoCloseAfterRefresh || isRefreshing || phase !== ResumePhase.Config || !resumeAnalysis) {
            return
        }

        setPendingAutoCloseAfterRefresh(false)
        if (resumeAnalysis.waitingCount === 0 && resumeAnalysis.readyCount === 0 && resumeAnalysis.confirmedCount > 0) {
            handleSuccessfulClose()
        }
    }, [handleSuccessfulClose, isRefreshing, pendingAutoCloseAfterRefresh, phase, resumeAnalysis])

    useEffect(() => {
        if (!open) {
            return
        }

        setPhase(ResumePhase.Config)
        setIsOptionsExpanded(true)
        setItemsPreflightStatus('idle')
        setExecutionItems([])
        broadcastedSequencesRef.current = new Set()
        failedSequencesRef.current = new Set()
        recoverPendingEntriesRef.current = new Map()
        roundReadySequencesRef.current = null
        roundRunTransactionSnapshotsRef.current = null
        setAccessKeyExpiresAtInput("")
        setIsPreparingAccessKey(false)
        setActiveAccessKeyRecord(null)
        setIsNewAccessKey(false)
        setAccessKeyOnchainExpiry(null)
        setAccessKeyRemainingLimitRaw(null)
        setAccessKeyFeeTokenRemainingLimitRaw(null)
        setAccessKeyPreparationError(null)
        setPendingRecoverCount(0)
        setIsSubmittingPendingRecovery(false)
        setIsForceClosingAfterRecovery(false)
        setIsRecoverRetryOnlyMode(false)
        setTxView(initialTransactionExecutionViewState)
        clearFinalizingTimers()
        setIsFinalizing(false)
        setIsCloseEnabled(false)
    }, [clearFinalizingTimers, open, runId])

    useEffect(() => {
        if (!open || phase !== ResumePhase.Config) {
            return
        }
        if (itemsPreflightStatus !== 'idle') {
            return
        }
        void loadExecutionItemsPreflight()
    }, [itemsPreflightStatus, loadExecutionItemsPreflight, open, phase])

    useEffect(() => {
        if (!open || phase !== ResumePhase.Config || !useAccessKey || !address || !isConnected) {
            return
        }
        void loadAccessKeyState(address as Address, false, true)
    }, [address, isConnected, loadAccessKeyState, open, phase, useAccessKey])

    useEffect(() => {
        if (!open || !allSuccess || isForceClosingAfterRecovery) {
            clearFinalizingTimers()
            setIsFinalizing(false)
            setIsCloseEnabled(false)
            return
        }
        beginFinalizingCloseWindow()

        return () => {
            clearFinalizingTimers()
            setIsFinalizing(false)
            setIsCloseEnabled(false)
        }
    }, [allSuccess, beginFinalizingCloseWindow, clearFinalizingTimers, isForceClosingAfterRecovery, open])

    useEffect(() => {
        return () => {
            clearFinalizingTimers()
        }
    }, [clearFinalizingTimers])

    useEffect(() => {
        let accessKeyRecord: StoredAccessKeyPair | null = null
        let accessKeyAccount: ReturnType<typeof Account.fromWebCryptoP256> | null = null
        let accessKeyReady = false
        let publicClient: ReturnType<typeof createPublicClient> | null = null

        const subscription = processTransactionsSubjectRef.current.pipe(
            map(() => wizardContextRef.current),
            exhaustMap((source) => {
                if (!source?.address) {
                    dispatchTransactionEvent({
                        type: 'error',
                        message: formatTransactionStageErrorRef.current('idle', new Error('wallet address not available')),
                    })
                    return of(null)
                }

                const context = source as WizardContext & { address: Address }
                accessKeyRecord = null
                accessKeyAccount = null
                accessKeyReady = false

                const groupedItems = new Map<number, Item[]>()
                for (const item of context.items) {
                    const sequenceItems = groupedItems.get(item.txSequence)
                    if (sequenceItems) sequenceItems.push(item)
                    else groupedItems.set(item.txSequence, [item])
                }

                const snapshotsForRound = roundRunTransactionSnapshotsRef.current
                const latestResumeAnalysis = computeResumeAnalysis(snapshotsForRound)
                const latestReadySequences = Array.from(groupedItems.keys())
                    .sort((a, b) => a - b)
                    .filter((txSequence) => latestResumeAnalysis?.actions.get(txSequence) === 'sign-and-broadcast-now')
                if (roundReadySequencesRef.current == null) {
                    roundReadySequencesRef.current = [...latestReadySequences]
                }
                const readySequences = (roundReadySequencesRef.current ?? latestReadySequences).filter((txSequence) =>
                    groupedItems.has(txSequence),
                )
                const sequenceSlotByTxSequence = new Map<number, number>(
                    readySequences.map((txSequence, index) => [txSequence, index + 1]),
                )
                const snapshotBySequence = new Map(
                    (snapshotsForRound ?? []).map((snapshot) => [snapshot.txSequence, snapshot]),
                )
                const shouldResumeViaScheduledSubmit =
                    !isRecoverMode
                    && context.scheduled
                    && typeof context.validAfter === 'number'
                    && typeof context.validBefore === 'number'
                    && Math.floor(Date.now() / 1000) < context.validBefore
                    && readySequences.length > 0
                    && readySequences.every((txSequence) => {
                        const snapshot = snapshotBySequence.get(txSequence)
                        return snapshot != null
                            && snapshot.status == null
                            && (
                                snapshot.latestScheduledTxRequestStatus == null
                                || snapshot.latestScheduledTxRequestStatus === 'failed'
                            )
                    })
                const sequencesToProcess = readySequences.filter(
                    (txSequence) => !broadcastedSequencesRef.current.has(txSequence),
                )
                const readySequenceSet = new Set(readySequences)
                let roundBroadcastedCount = readySequences.reduce(
                    (count, txSequence) => count + (broadcastedSequencesRef.current.has(txSequence) ? 1 : 0),
                    0,
                )
                const processSlotByTxSequence = new Map<number, number>(
                    sequencesToProcess.map((txSequence, index) => [txSequence, index + 1]),
                )

                failedSequencesRef.current = new Set()
                context.dispatchTransactionEvent({
                    type: 'reset',
                    mode: shouldResumeViaScheduledSubmit ? 'scheduled' : 'direct',
                    totalCount: readySequences.length,
                    broadcastedCount: roundBroadcastedCount,
                    failedCount: 0,
                    sequenceOrder: sequencesToProcess,
                })

                if (sequencesToProcess.length === 0) {
                    if (isRecoverMode) {
                        const pendingRecoverEntries = toSortedRecoverEntries(recoverPendingEntriesRef.current)
                        if (pendingRecoverEntries.length > 0) {
                            context.dispatchTransactionEvent({
                                type: 'stage',
                                stage: 'broadcast',
                                statusText: 'Submitting recovery...',
                            })
                            return from(
                                recoverRun(context.runId, { entries: pendingRecoverEntries }).catch((error: unknown) => {
                                    throw createTransactionStageFailure('broadcast', error)
                                }),
                            ).pipe(
                                tap((nextRun) => {
                                    patchRunRef.current(nextRun)
                                    pendingRecoverEntries.forEach((entry) => {
                                        recoverPendingEntriesRef.current.delete(entry.txSequence)
                                    })
                                    context.dispatchTransactionEvent({
                                        type: 'success',
                                        statusText: 'Finalizing...',
                                    })
                                }),
                            )
                        }
                    }

                    context.dispatchTransactionEvent({
                        type: 'stage',
                        stage: shouldResumeViaScheduledSubmit ? 'scheduled-submit' : 'broadcast',
                        statusText: shouldResumeViaScheduledSubmit
                            ? 'Submitting to backend...'
                            : `${roundBroadcastedCount} / ${readySequences.length} broadcasted`,
                    })
                    context.dispatchTransactionEvent({
                        type: 'success',
                        statusText: 'Finalizing...',
                    })
                    return of(null)
                }

                if (readySequences.length > Number(RESERVED_NONCE_KEYS_PER_RUN)) {
                    context.dispatchTransactionEvent({
                        type: 'error',
                        message: formatTransactionStageErrorRef.current(
                            'sign',
                            new Error('tx sequence count exceeds reserved nonce key range'),
                        ),
                    })
                    return of(null)
                }

                const readyRunTokenAmountRaw = sequencesToProcess.reduce((sum, txSequence) => {
                    const sequenceItems = groupedItems.get(txSequence) ?? []
                    const sequenceAmountRaw = sequenceItems.reduce(
                        (sequenceSum, item) => sequenceSum + BigInt(item.amount ?? "0"),
                        BigInt(0),
                    )
                    return sum + sequenceAmountRaw
                }, BigInt(0))
                const readyFeeTokenBufferRaw = context.feeTokenBufferRaw * BigInt(sequencesToProcess.length)
                const readyAccessKeyTokenAmountRaw = context.effectiveFeeTokenAddress === context.normalizedRunTokenAddress
                    ? readyRunTokenAmountRaw + readyFeeTokenBufferRaw
                    : readyRunTokenAmountRaw
                const readyAccessKeyFeeTokenAmountRaw = context.effectiveFeeTokenAddress === context.normalizedRunTokenAddress
                    ? BigInt(0)
                    : readyFeeTokenBufferRaw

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
                    // 0) 如果需要 access key，先做一次本轮批次级的检查和补额度。
                    concatMap(async ({ sequencesToProcess }) => {
                        if (!context.useAccessKey || accessKeyReady) {
                            return from(sequencesToProcess)
                        }

                        let currentStage: TransactionExecutionStage = 'access-key-check'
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

                            const [keyInfo, runTokenRemaining, feeTokenRemaining] = await Promise.all([
                                publicClient!.readContract({
                                    address: ACCOUNT_KEYCHAIN_PRECOMPILE,
                                    abi: Abis.accountKeychain,
                                    functionName: 'getKey',
                                    args: [context.address, resolvedAccessKeyRecord.accessKeyAddress as Address],
                                }),
                                publicClient!.readContract({
                                    address: ACCOUNT_KEYCHAIN_PRECOMPILE,
                                    abi: Abis.accountKeychain,
                                    functionName: 'getRemainingLimit',
                                    args: [context.address, resolvedAccessKeyRecord.accessKeyAddress as Address, context.runTokenAddress],
                                }),
                                context.effectiveFeeTokenAddress !== context.normalizedRunTokenAddress
                                    ? publicClient!.readContract({
                                        address: ACCOUNT_KEYCHAIN_PRECOMPILE,
                                        abi: Abis.accountKeychain,
                                        functionName: 'getRemainingLimit',
                                        args: [context.address, resolvedAccessKeyRecord.accessKeyAddress as Address, context.effectiveFeeTokenAddress],
                                    })
                                    : Promise.resolve(BigInt(0)),
                            ])

                            const parsed = keyInfo as {
                                keyId?: string
                                expiry?: bigint
                                enforceLimits?: boolean
                                isRevoked?: boolean
                            }
                            const normalizedStored = resolvedAccessKeyRecord.accessKeyAddress.toLowerCase()
                            const onchainKeyId = (parsed.keyId ?? '').toLowerCase()
                            const isZeroKey = /^0x0{40}$/.test(onchainKeyId)
                            const expiry = typeof parsed.expiry === 'bigint' ? parsed.expiry : BigInt(String(parsed.expiry ?? 0))
                            const nowSec = BigInt(Math.floor(Date.now() / 1000))
                            const runTokenRemainingRaw = typeof runTokenRemaining === 'bigint' ? runTokenRemaining : BigInt(String(runTokenRemaining))
                            const feeTokenRemainingRaw = typeof feeTokenRemaining === 'bigint' ? feeTokenRemaining : BigInt(String(feeTokenRemaining))
                            const enforceLimits = Boolean(parsed.enforceLimits)

                            if (!onchainKeyId || isZeroKey || onchainKeyId !== normalizedStored || Boolean(parsed.isRevoked)) {
                                throw new Error('access key is not authorized')
                            }
                            if (expiry > BigInt(0) && expiry <= nowSec) {
                                throw new Error('access key has expired')
                            }

                            if (enforceLimits) {
                                const limitUpdateCalls: Array<{ token: Address; amount: bigint }> = []
                                if (runTokenRemainingRaw < readyAccessKeyTokenAmountRaw) {
                                    limitUpdateCalls.push({
                                        token: context.runTokenAddress,
                                        amount: readyAccessKeyTokenAmountRaw,
                                    })
                                }
                                if (
                                    readyAccessKeyFeeTokenAmountRaw > BigInt(0)
                                    && feeTokenRemainingRaw < readyAccessKeyFeeTokenAmountRaw
                                ) {
                                    limitUpdateCalls.push({
                                        token: context.effectiveFeeTokenAddress,
                                        amount: readyAccessKeyFeeTokenAmountRaw,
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
                                assertExecutionConnectionStillValid(
                                    context.runWalletAddress,
                                    context.chain.id,
                                )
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
                                                token: context.runTokenAddress,
                                                amount: readyAccessKeyTokenAmountRaw,
                                            },
                                            ...(readyAccessKeyFeeTokenAmountRaw > BigInt(0)
                                                ? [{
                                                    token: context.effectiveFeeTokenAddress,
                                                    amount: readyAccessKeyFeeTokenAmountRaw,
                                                }]
                                                : []),
                                        ],
                                    ],
                                })
                                await sendTransactionSyncRef.current({
                                    calls: [{ to: ACCOUNT_KEYCHAIN_PRECOMPILE, data: authorizeKeyData }],
                                    feeToken: context.effectiveFeeTokenAddress,
                                } as never)
                                await new Promise((resolve) => setTimeout(resolve, 2000))
                            }

                            accessKeyRecord = resolvedAccessKeyRecord
                            accessKeyAccount = Account.fromWebCryptoP256(
                                resolvedAccessKeyRecord.keyPair as Awaited<ReturnType<typeof WebCryptoP256.createKeyPair>>,
                                { access: context.address },
                            )
                            accessKeyReady = true
                            return from(sequencesToProcess)
                        } catch (error) {
                            if (isTransactionStageFailure(error)) {
                                throw error
                            }
                            throw createTransactionStageFailure(currentStage, error)
                        }
                    }),
                    concatMap((sequencesToProcess) => sequencesToProcess),
                    // 1) 先回到 sequence 列表，再展开成逐个分片的种子状态。
                    map((txSequence) => ({
                        context,
                        sequenceItems: groupedItems.get(txSequence) ?? [],
                        totalCount: readySequences.length,
                        toProcessCount: sequencesToProcess.length,
                        processSlot: processSlotByTxSequence.get(txSequence),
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
                            typeof rawState.processSlot !== 'number'
                            || rawState.processSlot <= 0
                            || rawState.processSlot > rawState.toProcessCount
                        ) {
                            throw createTransactionStageFailure(
                                'sign',
                                new Error('tx sequence process slot is invalid'),
                                rawState.txSequence,
                            )
                        }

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
                            processSlot: rawState.processSlot!,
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
                    // 3) 切到签名阶段；串行 direct 仅更新当前进度文案。
                    tap((state: SequenceFlowState) => {
                        if (shouldResumeViaScheduledSubmit || state.context.useConcurrentTx) {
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
                                if (!shouldResumeViaScheduledSubmit && !state.context.useConcurrentTx) {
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
                                    current: state.processSlot,
                                    total: state.toProcessCount,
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
                                            ...(shouldResumeViaScheduledSubmit && typeof state.context.validAfter === 'number'
                                                ? { validAfter: state.context.validAfter }
                                                : {}),
                                            ...(shouldResumeViaScheduledSubmit && typeof state.context.validBefore === 'number'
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
                                    ...(shouldResumeViaScheduledSubmit && typeof state.context.validAfter === 'number'
                                        ? { validAfter: state.context.validAfter }
                                        : {}),
                                    ...(shouldResumeViaScheduledSubmit && typeof state.context.validBefore === 'number'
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
                    // 6) scheduled / concurrent 缓存 signed tx；direct+access key 串行则本地签名后直接广播。
                    concatMap((state: SequenceFlowState) => {
                        if (shouldResumeViaScheduledSubmit) {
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

                        // 7.1) access key 串行路径：先 prepare + sign，再本地广播。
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
                                        if (readySequenceSet.has(state.txSequence)) {
                                            roundBroadcastedCount += 1
                                        }
                                        state.context.dispatchTransactionEvent({
                                            type: 'broadcasted',
                                            count: roundBroadcastedCount,
                                        })
                                        if (isRecoverMode) {
                                            recoverPendingEntriesRef.current.set(submittedEntry.txSequence, submittedEntry.txHash)
                                            setPendingRecoverCount(recoverPendingEntriesRef.current.size)
                                        } else {
                                            state.context.submitBroadcastedTxsInBackground([submittedEntry])
                                        }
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

                        // 7.2) wallet 串行路径：直接 sendTransactionSync 广播。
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

                        console.info('[ExecuteResumeModal][direct-broadcast][start]', {
                            runId: state.context.runId,
                            txSequence: state.txSequence,
                            nonceKey: state.nonceKey.toString(),
                        })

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
                                    if (isRecoverMode && !state.context.useConcurrentTx) {
                                        console.info('[ExecuteResumeModal][recover-direct-rootkey][send-start]', {
                                            runId: state.context.runId,
                                            txSequence: state.txSequence,
                                            nonceKey: state.nonceKey.toString(),
                                            nonce: prepareNonce,
                                            payload: {
                                                ...state.txPayloadBase,
                                                nonce: prepareNonce,
                                            },
                                        })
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
                                    if (readySequenceSet.has(state.txSequence)) {
                                        roundBroadcastedCount += 1
                                    }
                                    state.context.dispatchTransactionEvent({
                                        type: 'broadcasted',
                                        count: roundBroadcastedCount,
                                    })
                                    if (isRecoverMode) {
                                        recoverPendingEntriesRef.current.set(submittedEntry.txSequence, submittedEntry.txHash)
                                        setPendingRecoverCount(recoverPendingEntriesRef.current.size)
                                    } else {
                                        state.context.submitBroadcastedTxsInBackground([submittedEntry])
                                    }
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
                    }),
                    // 7) 收集本轮所有分片结果，再做批处理收口。
                    bufferCount(sequencesToProcess.length),
                    concatMap((results: BufferedExecutionResult[]) => {
                        if (results.length === 0) {
                            return of(null)
                        }

                        const state = results[0]!

                        if (shouldResumeViaScheduledSubmit) {
                            state.context.dispatchTransactionEvent({ type: 'clear-sequence-order' })
                            state.context.dispatchTransactionEvent({
                                type: 'stage',
                                stage: 'scheduled-submit',
                                statusText: 'Submitting to backend...',
                            })
                            console.info('[ExecuteResumeModal][submit-scheduled-tx][start]', {
                                runId: state.context.runId,
                                txSequencCount: results.length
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
                                }),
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

                            const finalizeConcurrentResults = async (
                                settledResults: PromiseSettledResult<SubmittedEntry>[],
                                txSequences: number[],
                            ) => {
                                const fulfilledEntries: SubmittedEntry[] = []
                                const failedEntries: { txSequence: number; reason: unknown }[] = []

                                settledResults.forEach((settledResult, index) => {
                                    if (settledResult.status === 'fulfilled') {
                                        fulfilledEntries.push(settledResult.value)
                                        broadcastedSequencesRef.current.add(settledResult.value.txSequence)
                                        if (readySequenceSet.has(settledResult.value.txSequence)) {
                                            roundBroadcastedCount += 1
                                        }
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
                                        count: roundBroadcastedCount,
                                    })
                                    if (isRecoverMode) {
                                        fulfilledEntries.forEach((entry) => {
                                            recoverPendingEntriesRef.current.set(entry.txSequence, entry.txHash)
                                        })
                                        setPendingRecoverCount(recoverPendingEntriesRef.current.size)
                                        const pendingRecoverEntries = toSortedRecoverEntries(recoverPendingEntriesRef.current)
                                        state.context.dispatchTransactionEvent({
                                            type: 'stage',
                                            stage: 'broadcast',
                                            statusText: 'Submitting recovery...',
                                        })
                                        const nextRun = await recoverRun(state.context.runId, {
                                            entries: pendingRecoverEntries,
                                        }).catch((error: unknown) => {
                                            throw createTransactionStageFailure('broadcast', error)
                                        })
                                        patchRunRef.current(nextRun)
                                        pendingRecoverEntries.forEach((entry) => {
                                            recoverPendingEntriesRef.current.delete(entry.txSequence)
                                        })
                                        setPendingRecoverCount(recoverPendingEntriesRef.current.size)
                                    } else {
                                        state.context.submitBroadcastedTxsInBackground(fulfilledEntries)
                                    }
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
                                        statusText: `${roundBroadcastedCount} / ${state.totalCount} broadcasted`,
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
                            const signedEntries = results
                                .map((result) => result.signedEntry)
                                .filter(Boolean) as SignedEntry[]
                            if (signedEntries.length !== results.length) {
                                throw createTransactionStageFailure(
                                    'sign',
                                    new Error('missing signed transaction for concurrent broadcast'),
                                )
                            }

                            console.info('[ExecuteResumeModal][concurrent-broadcast][start]', {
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
                                mergeMap((settledResults) =>
                                    from(
                                        finalizeConcurrentResults(
                                            settledResults,
                                            signedEntries.map((entry) => entry.txSequence),
                                        ),
                                    )),
                            )
                        }

                        if (isRecoverMode) {
                            const pendingRecoverEntries = toSortedRecoverEntries(recoverPendingEntriesRef.current)
                            if (pendingRecoverEntries.length > 0) {
                                state.context.dispatchTransactionEvent({
                                    type: 'stage',
                                    stage: 'broadcast',
                                    statusText: 'Submitting recovery...',
                                })
                                return from(
                                    recoverRun(state.context.runId, { entries: pendingRecoverEntries }).catch((error: unknown) => {
                                        throw createTransactionStageFailure('broadcast', error)
                                    }),
                                ).pipe(
                                    tap((nextRun) => {
                                        patchRunRef.current(nextRun)
                                        pendingRecoverEntries.forEach((entry) => {
                                            recoverPendingEntriesRef.current.delete(entry.txSequence)
                                        })
                                        setPendingRecoverCount(recoverPendingEntriesRef.current.size)
                                        state.context.dispatchTransactionEvent({
                                            type: 'success',
                                            statusText: 'Finalizing...',
                                        })
                                    }),
                                    map(() => results),
                                )
                            }
                        }

                        state.context.dispatchTransactionEvent({
                            type: 'success',
                            statusText: 'Finalizing...',
                        })
                        return of(results)
                    }),
                    // 9) 本轮内层流统一收口错误，避免主 subject 死亡。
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
        processTransactionsSubscriptionRef.current = subscription

        return () => {
            subscription.unsubscribe()
            processTransactionsSubscriptionRef.current = null
        }
    }, [])

    const renderReadonlyExecutionOptions = () => (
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
                className={`grid transition-[grid-template-rows,opacity,transform] duration-300 ease-out ${isOptionsExpanded
                    ? 'grid-rows-[1fr] opacity-100 translate-y-0'
                    : 'grid-rows-[0fr] opacity-0 -translate-y-1'
                    }`}
            >
                <div className="min-h-0 overflow-hidden">
                    <div className="mt-2 text-[12px] tempo-muted">
                        Resume reuses the original setup and continues safe sequences only.
                    </div>
                    <div className="mt-4 pt-1 flex flex-col gap-2">
                        {hasScheduledOption ? (
                            <div className="flex items-center justify-between gap-4">
                                <div className="text-[11px] tempo-muted uppercase tracking-wider">Scheduled Transactions</div>
                                <Switch
                                    checked={metadata.scheduled?.enabled === true}
                                    disabled
                                    aria-label="Scheduled transactions setting"
                                />
                            </div>
                        ) : null}
                        {hasScheduledOption && metadata.scheduled?.enabled ? (
                            <div className="flex flex-col items-end gap-1 mb-1">
                                <div className="w-[320px] grid grid-cols-[84px_220px] items-center justify-end gap-x-3">
                                    <div className="text-[8px] text-right tempo-muted/80 uppercase tracking-[0.14em] tempo-mono whitespace-nowrap">Execute After</div>
                                    <div className="w-[220px] text-[11px] text-foreground tempo-mono whitespace-nowrap text-right">
                                        {formatOptionalTimestamp(metadata.scheduled?.validAfter)}
                                    </div>
                                </div>
                                <div className="w-[320px] grid grid-cols-[84px_220px] items-center justify-end gap-x-3">
                                    <div className="text-[8px] text-right tempo-muted/80 uppercase tracking-[0.14em] tempo-mono whitespace-nowrap">Expire At</div>
                                    <div className="w-[220px] text-[11px] text-foreground tempo-mono whitespace-nowrap text-right">
                                        {formatOptionalTimestamp(metadata.scheduled?.validBefore)}
                                    </div>
                                </div>
                            </div>
                        ) : null}
                        {hasConcurrentOption ? (
                            <div className="flex items-center justify-between gap-4">
                                <div className="text-[11px] tempo-muted uppercase tracking-wider">Concurrent Transactions</div>
                                <Switch
                                    checked={useConcurrentTx}
                                    disabled
                                    aria-label="Concurrent transactions setting"
                                />
                            </div>
                        ) : null}
                        {hasAccessKeyOption ? (
                            <div className="flex items-center justify-between gap-4">
                                <div className="text-[11px] tempo-muted uppercase tracking-wider">Use Access Key</div>
                                <Switch
                                    checked={useAccessKey}
                                    disabled
                                    aria-label="Use access key setting"
                                />
                            </div>
                        ) : null}
                        {hasAccessKeyOption && useAccessKey ? (
                            <div className="flex flex-col items-end gap-1 mb-1">
                                {phase === ResumePhase.Config && !isNewAccessKey && activeAccessKeyRecord ? (
                                    <div className="w-[420px] flex justify-end mb-1">
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            className="h-7 px-2 text-[11px] tempo-mono tempo-muted hover:bg-muted/30 hover:!text-[var(--tempo-blue)] cursor-pointer"
                                            disabled={isPreparingAccessKey || !address}
                                            onClick={() => {
                                                if (!address) return
                                                void loadAccessKeyState(address as Address, true, true)
                                            }}
                                        >
                                            Create New Access Key
                                        </Button>
                                    </div>
                                ) : null}
                                <div className="w-[420px] grid grid-cols-[184px_220px] items-center justify-end gap-x-3">
                                    <div className="text-[8px] text-right tempo-muted/80 uppercase tracking-[0.14em] tempo-mono whitespace-nowrap">Expire At</div>
                                    <div className="w-[220px] flex justify-end">
                                        {isPreparingAccessKey ? (
                                            <div className="w-[220px] text-[11px] tempo-muted tempo-mono whitespace-nowrap text-right">
                                                Preparing access key...
                                            </div>
                                        ) : requiresAccessKeyExpiryInput ? (
                                            <Input
                                                type="datetime-local"
                                                value={accessKeyExpiresAtInput}
                                                onChange={(event) => setAccessKeyExpiresAtInput(event.target.value)}
                                                className="tempo-datetime-compact w-[144px] h-6 !text-[11px] md:!text-[11px] tempo-mono shadow-none bg-transparent border-0 rounded-none px-0 text-right focus-visible:ring-0 focus-visible:outline-none"
                                                min={nowDateTimeLocalInput}
                                            />
                                        ) : (
                                            <div className="w-[220px] text-[11px] text-foreground tempo-mono whitespace-nowrap text-right">
                                                {accessKeyOnchainExpiry !== null
                                                    ? formatDateTimeInputDisplay(formatUnixSecondsForInput(accessKeyOnchainExpiry))
                                                    : formatOptionalTimestamp(accessKeyExpireAt)}
                                            </div>
                                        )}
                                    </div>
                                </div>
                                <div className="w-[420px] grid grid-cols-[184px_220px] items-center justify-end gap-x-3">
                                    <div className="text-[8px] text-right tempo-muted/80 uppercase tracking-[0.14em] tempo-mono whitespace-nowrap">Token Amount  Spending Limits</div>
                                    <div className="w-[220px] text-[11px] text-foreground tempo-mono whitespace-nowrap text-right">
                                        {formatAccessKeyDisplayAmount(accessKeyTokenAmountDisplayRaw, runTokenDecimals)}
                                        {isFeeTokenSameAsRunToken ? " (+0.5 fee/tx)" : ""}
                                    </div>
                                </div>
                                {accessKeyFeeTokenAmountDisplayRaw !== null ? (
                                    <div className="w-[420px] grid grid-cols-[184px_220px] items-center justify-end gap-x-3">
                                        <div className="text-[8px] text-right tempo-muted/80 uppercase tracking-[0.14em] tempo-mono whitespace-nowrap">Fee Token Amount Spending Limits</div>
                                        <div className="w-[220px] text-[11px] text-foreground tempo-mono whitespace-nowrap text-right">
                                            {formatAccessKeyDisplayAmount(accessKeyFeeTokenAmountDisplayRaw, selectedFeeTokenDecimals)}
                                        </div>
                                    </div>
                                ) : null}
                                {!isNewAccessKey && accessKeyRemainingLimitRaw !== null ? (
                                    <div className="w-[420px] grid grid-cols-[184px_220px] items-center justify-end gap-x-3">
                                        <div className="text-[8px] text-right tempo-muted/80 uppercase tracking-[0.14em] tempo-mono whitespace-nowrap">Current Remaining Limit</div>
                                        <div className="w-[220px] text-[11px] text-foreground tempo-mono whitespace-nowrap text-right">
                                            {formatAccessKeyDisplayAmount(accessKeyRemainingLimitRaw, runTokenDecimals)}
                                        </div>
                                    </div>
                                ) : null}
                                {!isNewAccessKey && accessKeyFeeTokenAmountDisplayRaw !== null && accessKeyFeeTokenRemainingLimitRaw !== null ? (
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
                                {accessKeyPreparationError ? (
                                    <div className="w-full text-[10px] tempo-status-error text-right whitespace-nowrap">
                                        {accessKeyPreparationError}
                                    </div>
                                ) : null}
                            </div>
                        ) : null}
                        {useCustomFeeToken ? (
                            <div className="flex items-center justify-between gap-4">
                                <div className="text-[11px] tempo-muted uppercase tracking-wider">Use Custom Fee Token</div>
                                <Switch
                                    checked
                                    disabled
                                    aria-label="Use custom fee token setting"
                                />
                            </div>
                        ) : null}
                        {useCustomFeeToken ? (
                            <div className="flex flex-col items-end gap-1 mb-1">
                                <div className="w-[320px] grid grid-cols-[84px_220px] items-center justify-end gap-x-3">
                                    <div className="text-[8px] text-right tempo-muted/80 uppercase tracking-[0.14em] tempo-mono whitespace-nowrap">Fee Token</div>
                                    <div className="w-[220px] text-[11px] text-foreground tempo-mono whitespace-nowrap text-right">
                                        {effectiveFeeTokenLabel}
                                    </div>
                                </div>
                            </div>
                        ) : null}
                    </div>
                </div>
            </div>
        </div>
    )

    const executingTransactionStatus = txView.status
    const processingStatusText = txView.statusText
    const processingMode = txView.mode
    const processingTotalCount = txView.totalCount
    const processingBroadcastedCount = txView.broadcastedCount
    const processingFailedCount = txView.failedCount
    const executingTransactionErrorMessage = txView.errorMessage

    const statusLabel = executingTransactionStatus === ExecutionStepStatus.failed
        ? 'Failed'
        : executingTransactionStatus === ExecutionStepStatus.success
            ? 'Completed'
            : executingTransactionStatus === ExecutionStepStatus.active
                ? 'In progress'
                : 'Pending'
    const isScheduledWindowExpired = metadata.scheduled?.enabled === true
        && typeof metadata.scheduled?.validBefore === 'number'
        && Math.floor(Date.now() / 1000) >= metadata.scheduled.validBefore
    const statusLabelClass = executingTransactionStatus === ExecutionStepStatus.failed
        ? 'tempo-status-error'
        : executingTransactionStatus === ExecutionStepStatus.success
            ? 'tempo-status-success'
            : executingTransactionStatus === ExecutionStepStatus.active
                ? 'text-[var(--tempo-fg)]'
                : 'tempo-muted'
    return (
        <Dialog open={open} onOpenChange={handleDialogOpenChange}>
            <DialogContent showCloseButton={false} className="p-0 border-none bg-transparent shadow-none max-w-none w-full">
                <DialogTitle className="sr-only">Resume Run</DialogTitle>
                <DialogDescription className="sr-only">
                    Review the current transaction status and continue processing resumable sequences.
                </DialogDescription>
                <Card className="w-full max-w-none tempo-popover shadow-none">
                    <CardHeader className="px-6">
                        <CardTitle className="tempo-text-card-title">Resume Run</CardTitle>
                        <CardDescription className="tempo-text-body">
                            {phase === ResumePhase.Config
                                ? isItemsPreflightLoading
                                    ? 'Preparing execution data...'
                                    : isItemsPreflightFailed
                                        ? 'Failed to load execution data.'
                                        : 'Review the current steps and continue only the sequences that are safe to resume.'
                                : 'Review the current steps and continue only the sequences that are safe to resume.'}
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="px-6 pt-6 tempo-t-border rounded-t-xl">
                        <div className="space-y-6">
                            {renderReadonlyExecutionOptions()}
                            <div className="-mx-6 px-6 pt-6 tempo-t-border rounded-t-xl">
                                <div>
                                    <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                                        <div className="space-y-1">
                                            <div className="text-[13px] font-semibold text-[var(--tempo-fg)]">
                                                1. Execute Run
                                            </div>
                                            <div className="text-[12px] tempo-muted mt-2">
                                                This run has already been executed.
                                            </div>
                                        </div>
                                        <div className="text-[12px] font-medium whitespace-nowrap tempo-status-success">
                                            Completed
                                        </div>
                                    </div>
                                    <div className="my-6 -mx-6 tempo-divider-dashed" />
                                </div>
                                <div>
                                    <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                                        <div className="space-y-1">
                                            <div className="text-[13px] font-semibold text-[var(--tempo-fg)]">
                                                2. Processing Transactions
                                            </div>
                                            <div className="text-[12px] tempo-muted mt-2">
                                                Resume continues only the sequences that are safe to process.
                                            </div>
                                            {isScheduledWindowExpired ? (
                                                <div className="text-[11px] tempo-status-warning tempo-mono">
                                                    Scheduled window expired. Scheduled submission is no longer available; execution will continue with direct signing and broadcasting.
                                                </div>
                                            ) : null}
                                            {phase === ResumePhase.Config ? (
                                                <>
                                                    {isRefreshing ? (
                                                        <div className="text-[11px] tempo-muted tempo-mono">
                                                            Refreshing latest transaction status...
                                                        </div>
                                                    ) : (
                                                        <div className="text-[11px] tempo-muted tempo-mono">
                                                            {resumeAnalysis?.confirmedCount ?? 0} confirmed
                                                            {" · "}
                                                            {resumeAnalysis?.waitingCount ?? 0} waiting
                                                            {" · "}
                                                            {resumeAnalysis?.readyCount ?? 0} ready
                                                        </div>
                                                    )}
                                                    {!isRefreshing && resumeAnalysis?.readyCount === 0 ? (
                                                        <div className="text-[11px] tempo-muted tempo-mono">
                                                            There are no sequences ready to be processed at this time.
                                                        </div>
                                                    ) : null}
                                                </>
                                            ) : null}
                                            {processingStatusText ? (
                                                <div className="text-[11px] tempo-muted tempo-mono">
                                                    {processingStatusText}
                                                </div>
                                            ) : null}
                                            {processingMode === 'direct'
                                                && processingTotalCount > 0
                                                && !isRecoverRetryOnlyMode
                                                && !useConcurrentTx ? (
                                                <div className="text-[11px] tempo-muted tempo-mono">
                                                    {processingBroadcastedCount} / {processingTotalCount} broadcasted
                                                    {" · "}
                                                    {Math.max(processingTotalCount - processingBroadcastedCount - processingFailedCount, 0)} pending
                                                </div>
                                            ) : null}
                                            {processingMode === 'direct'
                                                && processingTotalCount > 0
                                                && !isRecoverRetryOnlyMode
                                                && useConcurrentTx
                                                && processingFailedCount > 0 ? (
                                                <div className="text-[11px] tempo-muted tempo-mono">
                                                    {processingFailedCount} failed
                                                </div>
                                            ) : null}
                                            {executingTransactionErrorMessage ? (
                                                <div className="text-[11px] tempo-status-error tempo-mono">
                                                    {executingTransactionErrorMessage}
                                                </div>
                                            ) : null}
                                        </div>
                                        <div className={`text-[12px] font-medium whitespace-nowrap ${statusLabelClass}`}>
                                            {statusLabel}
                                            {executingTransactionStatus === ExecutionStepStatus.active ? (
                                                <span className="tempo-ellipsis" aria-hidden />
                                            ) : null}
                                        </div>
                                    </div>
                                    {executingTransactionStatus === ExecutionStepStatus.failed ? (
                                        <div className="mt-3 space-y-3">
                                            <Button
                                                onClick={isRecoverRetryOnlyMode ? submitPendingRecoveryAndClose : handleRetryExecutingTransaction}
                                                disabled={isRefreshing || isSubmittingPendingRecovery}
                                                size="sm"
                                                className="tempo-btn-secondary cursor-pointer"
                                            >
                                                Retry
                                            </Button>
                                        </div>
                                    ) : null}
                                </div>
                            </div>
                        </div>
                    </CardContent>
                    <CardFooter className="tempo-t-border rounded-t-xl px-6 pt-6">
                        <div className="flex w-full items-center justify-between gap-3">
                            <div className="min-h-[16px] text-[11px] tempo-status-error tempo-mono">
                                {phase === ResumePhase.Config && isItemsPreflightFailed
                                    ? 'Failed to load execution items.'
                                    : null}
                            </div>
                            <div className="flex flex-row gap-2 justify-end">
                                {phase === ResumePhase.Config
                                    && !isItemsPreflightFailed
                                    && !!resumeAnalysis
                                    && resumeAnalysis.waitingCount === 0 ? (
                                    <Button
                                        onClick={handleStartExecution}
                                        disabled={
                                            !isConnected
                                            || !address
                                            || isRefreshing
                                            || !isItemsPreflightReady
                                            || !resumeAnalysis
                                            || resumeAnalysis.readyCount === 0
                                            || resumeAnalysis.waitingCount > 0
                                            || isAccessKeyConfigInvalid
                                        }
                                        size="sm"
                                        className="tempo-btn-primary cursor-pointer"
                                    >
                                        Continue
                                    </Button>
                                ) : null}
                                {phase === ResumePhase.Config && isItemsPreflightFailed ? (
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
                                ) : null}
                                {phase === ResumePhase.Config
                                    && !isItemsPreflightFailed
                                    && !!resumeAnalysis
                                    && resumeAnalysis.waitingCount > 0 ? (
                                    <Button
                                        variant="outline"
                                        onClick={handleRefreshStatus}
                                        disabled={isRefreshing}
                                        size="sm"
                                        className="tempo-btn-secondary cursor-pointer"
                                    >
                                        {isRefreshing ? 'Refreshing…' : 'Refresh'}
                                    </Button>
                                ) : null}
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
