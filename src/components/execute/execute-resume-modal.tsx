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
import { XIcon, Loader2, ChevronDown, ChevronRight } from "lucide-react"
import { Address, Hex, createPublicClient, http, maxUint256 } from "viem"
import { tempoModerato } from "viem/chains"
import { Abis, Account, Actions, WebCryptoP256 } from "viem/tempo"
import { useConnection, useWalletClient } from "wagmi"
import { Item, submitTxs } from "@/lib/api/runs"
import { buildTransferWithMemoCall } from "@/lib/chain/tempo"
import { getLatestAccessKeyByAccountAddress, type StoredAccessKeyPair } from "@/lib/access-key-storage"

const RESERVED_NONCE_KEYS_PER_RUN = BigInt(32)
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

type ResumeSequenceAction = 'none' | 'wait' | 'sign-and-broadcast-now'

type ResumeAnalysis = {
    activeCount: number
    failedCount: number
    waitingCount: number
    readyCount: number
    actions: Map<number, ResumeSequenceAction>
}

export type ExecuteResumeModalProps = {
    open: boolean
    onOpenChange: (open: boolean) => void
    runId: string
    runIndex: number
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
    items: Item[]
    refreshRun: () => Promise<void>
}

export function ExecuteResumeModal({
    open,
    onOpenChange,
    runId,
    runIndex,
    runMetadata,
    runWalletAddress,
    runFeeTokenAddress,
    runTokenAddress,
    runTokenDecimals,
    runTransactionSnapshots,
    items,
    refreshRun,
}: ExecuteResumeModalProps) {
    const connection = useConnection()
    const { address } = connection
    const isConnected = connection.status === "connected"
    const { data: walletClient } = useWalletClient()
    const normalizedRunTokenAddress = runTokenAddress.toLowerCase() as Address
    const effectiveFeeTokenAddress = (
        runFeeTokenAddress?.toLowerCase() as Address | undefined
    ) ?? normalizedRunTokenAddress
    const [phase, setPhase] = useState<ResumePhase>(ResumePhase.Config)
    const [isOptionsExpanded, setIsOptionsExpanded] = useState(true)
    const [resumeNowSec, setResumeNowSec] = useState(() => Math.floor(Date.now() / 1000))
    const [executingTransactionStatus, setExecutingTransactionStatus] = useState(ExecutionStepStatus.pending)
    const [processingStatusText, setProcessingStatusText] = useState<string | null>(null)
    const [processingTotalCount, setProcessingTotalCount] = useState(0)
    const [processingProcessedCount, setProcessingProcessedCount] = useState(0)
    const [processingFailedCount, setProcessingFailedCount] = useState(0)
    const [executeErrorMessage, setExecuteErrorMessage] = useState<string | null>(null)
    const [isRefreshing, setIsRefreshing] = useState(false)
    const failedSequencesRef = useRef<Set<number>>(new Set())

    const metadata = useMemo(() => (
        (runMetadata ?? {}) as {
            scheduled?: { enabled?: boolean; validAfter?: number; validBefore?: number }
            concurrent?: { enabled?: boolean }
            accessKey?: { enabled?: boolean }
        }
    ), [runMetadata])
    const useConcurrentTx = metadata.concurrent?.enabled === true
    const prefersAccessKey = metadata.accessKey?.enabled === true
    const runTokenAmountRaw = useMemo(
        () => items.reduce((sum, item) => sum + BigInt(item.amount ?? "0"), BigInt(0)),
        [items],
    )
    const feeTokenBufferRaw = useMemo(
        () => BigInt(10) ** BigInt(runTokenDecimals),
        [runTokenDecimals],
    )
    const accessKeyTokenAmountRaw = effectiveFeeTokenAddress === normalizedRunTokenAddress
        ? runTokenAmountRaw + feeTokenBufferRaw
        : runTokenAmountRaw

    const computeResumeAnalysis = useCallback((nowSec: number): ResumeAnalysis | null => {
        if (!runTransactionSnapshots) {
            return null
        }

        const isScheduledRun = metadata.scheduled?.enabled === true
        const validAfter = metadata.scheduled?.validAfter
        const validBefore = metadata.scheduled?.validBefore
        let activeCount = 0
        let failedCount = 0
        let waitingCount = 0
        let readyCount = 0
        const actions = new Map<number, ResumeSequenceAction>()

        for (const snapshot of runTransactionSnapshots) {
            const { txSequence, status: chainStatus, latestScheduledTxRequestStatus: reqStatus } = snapshot
            let action: ResumeSequenceAction = 'none'

            if (chainStatus === 'confirmed' || chainStatus === 'submitted') {
                action = chainStatus === 'confirmed' ? 'none' : 'wait'
                activeCount += 1
            } else if (chainStatus === 'failed' || reqStatus === 'failed') {
                action = 'sign-and-broadcast-now'
                failedCount += 1
                readyCount += 1
            } else if (reqStatus === 'pending') {
                if (typeof validBefore === 'number' && nowSec > validBefore) {
                    action = 'sign-and-broadcast-now'
                    readyCount += 1
                } else {
                    action = 'wait'
                    waitingCount += 1
                }
            } else {
                if (isScheduledRun && typeof validAfter === 'number' && nowSec < validAfter) {
                    action = 'wait'
                    waitingCount += 1
                } else {
                    action = 'sign-and-broadcast-now'
                    readyCount += 1
                }
            }

            actions.set(txSequence, action)
        }

        return {
            activeCount,
            failedCount,
            waitingCount,
            readyCount,
            actions,
        }
    }, [metadata.scheduled?.enabled, metadata.scheduled?.validAfter, metadata.scheduled?.validBefore, runTransactionSnapshots])

    const resumeAnalysis = useMemo(
        () => computeResumeAnalysis(resumeNowSec),
        [computeResumeAnalysis, resumeNowSec],
    )

    const canCloseModal = useMemo(
        () => executingTransactionStatus !== ExecutionStepStatus.active && !isRefreshing,
        [executingTransactionStatus, isRefreshing],
    )

    const formatOptionalTimestamp = useCallback((value?: number) => {
        if (typeof value !== 'number' || value <= 0) {
            return 'Not set'
        }

        return new Date(value * 1000).toLocaleString()
    }, [])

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
        setExecuteErrorMessage(null)

        try {
            if (!address) {
                throw new Error('wallet address not available')
            }

            const normalizedWalletAddress = address.toLowerCase()
            if (normalizedWalletAddress !== runWalletAddress.toLowerCase()) {
                throw new Error('Connected wallet does not match run wallet')
            }

            if (!walletClient) {
                throw new Error('wallet client not available')
            }

            const publicClient = createPublicClient({
                chain: tempoModerato,
                transport: http(),
            })

            let accessKeyRecord: StoredAccessKeyPair | null = null
            let accessKeyAccount: ReturnType<typeof Account.fromWebCryptoP256> | null = null
            let shouldUseAccessKeySigner = prefersAccessKey

            if (prefersAccessKey) {
                accessKeyRecord = await getLatestAccessKeyByAccountAddress(address)
                if (!accessKeyRecord?.keyPair || !accessKeyRecord.accessKeyAddress) {
                    shouldUseAccessKeySigner = false
                } else {
                    try {
                        const [keyInfo, remaining] = await Promise.all([
                            publicClient.readContract({
                                address: ACCOUNT_KEYCHAIN_PRECOMPILE,
                                abi: Abis.accountKeychain,
                                functionName: 'getKey',
                                args: [address as Address, accessKeyRecord.accessKeyAddress as Address],
                            }),
                            publicClient.readContract({
                                address: ACCOUNT_KEYCHAIN_PRECOMPILE,
                                abi: Abis.accountKeychain,
                                functionName: 'getRemainingLimit',
                                args: [address as Address, accessKeyRecord.accessKeyAddress as Address, runTokenAddress as Address],
                            }),
                        ])

                        const parsed = keyInfo as {
                            keyId?: string
                            expiry?: bigint
                            enforceLimits?: boolean
                            isRevoked?: boolean
                        }
                        const normalizedStored = accessKeyRecord.accessKeyAddress.toLowerCase()
                        const onchainKeyId = (parsed.keyId ?? '').toLowerCase()
                        const isZeroKey = /^0x0{40}$/.test(onchainKeyId)
                        const expiry = typeof parsed.expiry === 'bigint' ? parsed.expiry : BigInt(String(parsed.expiry ?? 0))
                        const nowSec = BigInt(Math.floor(Date.now() / 1000))
                        const remainingLimit = typeof remaining === 'bigint' ? remaining : BigInt(String(remaining))
                        const enforceLimits = Boolean(parsed.enforceLimits)

                        if (
                            !onchainKeyId
                            || isZeroKey
                            || onchainKeyId !== normalizedStored
                            || Boolean(parsed.isRevoked)
                            || (expiry > BigInt(0) && expiry <= nowSec)
                            || (enforceLimits && remainingLimit < accessKeyTokenAmountRaw)
                        ) {
                            shouldUseAccessKeySigner = false
                        } else {
                            accessKeyAccount = Account.fromWebCryptoP256(
                                accessKeyRecord.keyPair as Awaited<ReturnType<typeof WebCryptoP256.createKeyPair>>,
                                { access: address as Address },
                            )
                        }
                    } catch {
                        shouldUseAccessKeySigner = false
                    }
                }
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

            const latestResumeAnalysis = computeResumeAnalysis(Math.floor(Date.now() / 1000))
            const sequencesToProcess = Array.from(groupedItems.keys())
                .sort((a, b) => a - b)
                .filter((seq) => latestResumeAnalysis?.actions.get(seq) === 'sign-and-broadcast-now')

            setProcessingTotalCount(sequencesToProcess.length)
            setProcessingProcessedCount(0)
            failedSequencesRef.current = new Set()
            setProcessingFailedCount(0)

            if (sequencesToProcess.length === 0) {
                setProcessingStatusText('No transactions are ready to continue.')
                setExecutingTransactionStatus(ExecutionStepStatus.pending)
                return
            }

            const signedEntries: Array<{
                txSequence: number
                serializedTransaction: Hex
            }> = []
            const signerMode = shouldUseAccessKeySigner ? 'access-key' : 'wallet'
            const runIndexBig = BigInt(runIndex)
            if (runIndexBig <= BigInt(0)) {
                throw new Error('run index is invalid')
            }
            const nonceKeyStart =
                (maxUint256 - BigInt(1)) - ((runIndexBig - BigInt(1)) * RESERVED_NONCE_KEYS_PER_RUN)

            setProcessingStatusText(
                useConcurrentTx
                    ? `Signing ${sequencesToProcess.length} transactions...`
                    : `Processing tx 1 of ${sequencesToProcess.length}`,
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

                const txPayload = {
                    calls,
                    feeToken: effectiveFeeTokenAddress as Address,
                    nonceKey,
                    nonce: Number(nonce),
                }

                let serializedTransaction: Hex
                if (signerMode === 'access-key') {
                    if (!accessKeyAccount) {
                        throw new Error('access key account not available')
                    }
                    serializedTransaction = await accessKeyAccount.signTransaction(txPayload)
                } else {
                    serializedTransaction = await walletClient.signTransaction({
                        ...txPayload,
                        account: address as Address,
                        chain: tempoModerato,
                    })
                }

                signedEntries.push({
                    txSequence,
                    serializedTransaction,
                })
            }

            let processedCount = 0

            if (useConcurrentTx) {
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
                        processedCount += 1
                        setProcessingProcessedCount(processedCount)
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
            } else {
                for (const entry of signedEntries) {
                    setProcessingStatusText(`Processing tx ${processedCount + 1} of ${sequencesToProcess.length}`)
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

                    processedCount += 1
                    setProcessingProcessedCount(processedCount)
                    submitBroadcastedTxInBackground({
                        txSequence: entry.txSequence,
                        txHash,
                    })
                }
            }

            setProcessingStatusText(`${processedCount} / ${sequencesToProcess.length} processed`)
            setExecutingTransactionStatus(ExecutionStepStatus.success)
            await refreshRun()
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Failed to process transactions'
            setExecuteErrorMessage(message)
            setExecutingTransactionStatus(ExecutionStepStatus.failed)
        }
    }, [
        accessKeyTokenAmountRaw,
        address,
        computeResumeAnalysis,
        effectiveFeeTokenAddress,
        items,
        prefersAccessKey,
        refreshRun,
        runIndex,
        runTokenAddress,
        runWalletAddress,
        submitBroadcastedTxInBackground,
        useConcurrentTx,
        walletClient,
    ])

    const handleStartExecution = useCallback(() => {
        setPhase(ResumePhase.Executing)
        setTimeout(() => {
            void handleProcessTransaction()
        }, 0)
    }, [handleProcessTransaction])

    const handleRetry = useCallback(() => {
        setProcessingStatusText(null)
        setProcessingFailedCount(0)
        setProcessingProcessedCount(0)
        setExecuteErrorMessage(null)
        setTimeout(() => {
            void handleProcessTransaction()
        }, 0)
    }, [handleProcessTransaction])

    const handleRefreshStatus = useCallback(async () => {
        setIsRefreshing(true)
        await refreshRun()
        setResumeNowSec(Math.floor(Date.now() / 1000))
        setIsRefreshing(false)
    }, [refreshRun])

    useEffect(() => {
        if (!open) {
            return
        }

        setPhase(ResumePhase.Config)
        setIsOptionsExpanded(true)
        setExecutingTransactionStatus(ExecutionStepStatus.pending)
        setProcessingStatusText(null)
        setProcessingTotalCount(0)
        setProcessingProcessedCount(0)
        setProcessingFailedCount(0)
        setExecuteErrorMessage(null)
        setResumeNowSec(Math.floor(Date.now() / 1000))
    }, [open, runId])

    useEffect(() => {
        if (!open) {
            return
        }

        const interval = setInterval(() => {
            setResumeNowSec(Math.floor(Date.now() / 1000))
        }, 1000)

        return () => {
            clearInterval(interval)
        }
    }, [open])

    const statusLabel = executingTransactionStatus === ExecutionStepStatus.failed
        ? 'Failed'
        : executingTransactionStatus === ExecutionStepStatus.success
            ? 'Completed'
            : executingTransactionStatus === ExecutionStepStatus.active
                ? 'In progress'
                : 'Pending'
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
                    <DialogClose
                        className="ring-offset-background focus:ring-ring data-[state=open]:bg-accent data-[state=open]:text-muted-foreground absolute top-4 right-4 rounded-xs opacity-70 transition-opacity hover:opacity-100 focus:ring-2 focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 cursor-pointer z-50"
                        disabled={!canCloseModal}
                    >
                        <XIcon />
                        <span className="sr-only">Close</span>
                    </DialogClose>
                    <CardHeader className="px-6">
                        <CardTitle className="tempo-text-card-title">Resume Run</CardTitle>
                        <CardDescription className="tempo-text-body">
                            {phase === ResumePhase.Config
                                ? 'Review the execution setup, then continue the resumable sequences.'
                                : 'Review the current steps and continue only the sequences that are safe to resume.'}
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="px-6 pt-6 tempo-t-border rounded-t-xl">
                        {phase === ResumePhase.Config ? (
                            <div className="space-y-5">
                                <div>
                                    <h2 className="text-[13px] font-semibold text-foreground tempo-mono">Execution Options</h2>
                                    <div className="mt-2 text-[12px] tempo-muted">
                                        Resume keeps the original execution setup and only re-processes safe sequences.
                                    </div>
                                </div>
                                <div className="mt-4 pt-1 flex flex-col gap-2">
                                    <div className="flex items-center justify-between gap-4">
                                        <div className="text-[11px] tempo-muted uppercase tracking-wider">Scheduled Transactions</div>
                                        <div className="text-[11px] text-foreground tempo-mono">
                                            {metadata.scheduled?.enabled ? 'Enabled' : 'Disabled'}
                                        </div>
                                    </div>
                                    {metadata.scheduled?.enabled ? (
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
                                    <div className="flex items-center justify-between gap-4">
                                        <div className="text-[11px] tempo-muted uppercase tracking-wider">Concurrent Transactions</div>
                                        <div className="text-[11px] text-foreground tempo-mono">
                                            {useConcurrentTx ? 'Enabled' : 'Disabled'}
                                        </div>
                                    </div>
                                    <div className="flex items-center justify-between gap-4">
                                        <div className="text-[11px] tempo-muted uppercase tracking-wider">Use Access Key</div>
                                        <div className="text-[11px] text-foreground tempo-mono">
                                            {prefersAccessKey ? 'Preferred' : 'Disabled'}
                                        </div>
                                    </div>
                                </div>
                                <div className="my-6 -mx-6 tempo-divider-dashed" />
                                <div>
                                    <h2 className="text-[13px] font-semibold text-foreground tempo-mono">Current Status</h2>
                                    <div className="mt-2 text-[12px] tempo-muted">
                                        Overview of transaction sequences in this run.
                                    </div>
                                </div>
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="rounded-lg border border-[var(--tempo-border)] p-4 flex flex-col items-center justify-center bg-muted/20">
                                        <div className="text-2xl font-bold tempo-mono text-foreground">{resumeAnalysis?.activeCount ?? 0}</div>
                                        <div className="text-[11px] tempo-muted uppercase tracking-wider mt-1">Active</div>
                                    </div>
                                    <div className="rounded-lg border border-[var(--tempo-border)] p-4 flex flex-col items-center justify-center bg-muted/20">
                                        <div className="text-2xl font-bold tempo-mono text-foreground">{resumeAnalysis?.waitingCount ?? 0}</div>
                                        <div className="text-[11px] tempo-muted uppercase tracking-wider mt-1">Waiting</div>
                                    </div>
                                    <div className="rounded-lg border border-[var(--tempo-border)] p-4 flex flex-col items-center justify-center bg-muted/20">
                                        <div className="text-2xl font-bold tempo-mono tempo-status-error">{resumeAnalysis?.failedCount ?? 0}</div>
                                        <div className="text-[11px] tempo-status-error uppercase tracking-wider mt-1">Failed</div>
                                    </div>
                                    <div className="rounded-lg border border-[var(--tempo-border)] p-4 flex flex-col items-center justify-center bg-muted/20">
                                        <div className="text-2xl font-bold tempo-mono text-[var(--tempo-blue)]">{resumeAnalysis?.readyCount ?? 0}</div>
                                        <div className="text-[11px] text-[var(--tempo-blue)] uppercase tracking-wider mt-1">Ready to continue</div>
                                    </div>
                                </div>
                                {resumeAnalysis?.readyCount === 0 ? (
                                    <div className="text-[12px] text-center tempo-muted bg-muted/50 p-3 rounded-lg border border-[var(--tempo-border)]">
                                        There are no sequences ready to be processed at this time.
                                    </div>
                                ) : null}
                            </div>
                        ) : (
                            <div className="space-y-6">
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
                                        <div className="mt-4 pt-1 flex flex-col gap-2">
                                            <div className="flex items-center justify-between gap-4">
                                                <div className="text-[11px] tempo-muted uppercase tracking-wider">Scheduled Transactions</div>
                                                <div className="text-[11px] text-foreground tempo-mono">
                                                    {metadata.scheduled?.enabled ? 'Enabled' : 'Disabled'}
                                                </div>
                                            </div>
                                            {metadata.scheduled?.enabled ? (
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
                                            <div className="flex items-center justify-between gap-4">
                                                <div className="text-[11px] tempo-muted uppercase tracking-wider">Concurrent Transactions</div>
                                                <div className="text-[11px] text-foreground tempo-mono">
                                                    {useConcurrentTx ? 'Enabled' : 'Disabled'}
                                                </div>
                                            </div>
                                            <div className="flex items-center justify-between gap-4">
                                                <div className="text-[11px] tempo-muted uppercase tracking-wider">Use Access Key</div>
                                                <div className="text-[11px] text-foreground tempo-mono">
                                                    {prefersAccessKey ? 'Preferred' : 'Disabled'}
                                                </div>
                                            </div>
                                        </div>
                                    ) : null}
                                </div>
                                <div className="-mx-6 px-6 pt-6 tempo-t-border">
                                    <div>
                                        <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                                            <div className="space-y-1">
                                                <div className="text-[13px] font-semibold text-[var(--tempo-fg)]">
                                                    1. Execute Run
                                                </div>
                                                <div className="text-[12px] tempo-muted mt-2">
                                                    This run has already been created. Resume does not repeat this step.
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
                                                    Resume signs and broadcasts only the sequences that are safe to continue.
                                                </div>
                                                <div className="mt-3 grid grid-cols-2 gap-3">
                                                    <div className="rounded-lg border border-[var(--tempo-border)] p-3 flex flex-col items-center justify-center bg-muted/20">
                                                        <div className="text-xl font-bold tempo-mono text-foreground">{resumeAnalysis?.activeCount ?? 0}</div>
                                                        <div className="text-[10px] tempo-muted uppercase tracking-wider mt-1">Active</div>
                                                    </div>
                                                    <div className="rounded-lg border border-[var(--tempo-border)] p-3 flex flex-col items-center justify-center bg-muted/20">
                                                        <div className="text-xl font-bold tempo-mono text-foreground">{resumeAnalysis?.waitingCount ?? 0}</div>
                                                        <div className="text-[10px] tempo-muted uppercase tracking-wider mt-1">Waiting</div>
                                                    </div>
                                                    <div className="rounded-lg border border-[var(--tempo-border)] p-3 flex flex-col items-center justify-center bg-muted/20">
                                                        <div className="text-xl font-bold tempo-mono tempo-status-error">{resumeAnalysis?.failedCount ?? 0}</div>
                                                        <div className="text-[10px] tempo-status-error uppercase tracking-wider mt-1">Failed</div>
                                                    </div>
                                                    <div className="rounded-lg border border-[var(--tempo-border)] p-3 flex flex-col items-center justify-center bg-muted/20">
                                                        <div className="text-xl font-bold tempo-mono text-[var(--tempo-blue)]">{resumeAnalysis?.readyCount ?? 0}</div>
                                                        <div className="text-[10px] text-[var(--tempo-blue)] uppercase tracking-wider mt-1">Ready to continue</div>
                                                    </div>
                                                </div>
                                                {processingStatusText ? (
                                                    <div className="text-[11px] tempo-muted tempo-mono">
                                                        {processingStatusText}
                                                    </div>
                                                ) : null}
                                                {processingTotalCount > 0 ? (
                                                    <div className="text-[11px] tempo-muted tempo-mono">
                                                        {processingProcessedCount} / {processingTotalCount} processed
                                                        {" · "}
                                                        {Math.max(processingTotalCount - processingProcessedCount - processingFailedCount, 0)} remaining
                                                        {" · "}
                                                        {processingFailedCount} failed
                                                    </div>
                                                ) : null}
                                                {executeErrorMessage ? (
                                                    <div className="text-[11px] tempo-status-error tempo-mono">
                                                        {executeErrorMessage}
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
                                                    onClick={handleRetry}
                                                    disabled={isRefreshing}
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
                        )}
                    </CardContent>
                    <CardFooter className="tempo-t-border rounded-t-xl px-6 pt-6">
                        <div className="flex flex-row gap-2 w-full justify-end">
                            {phase === ResumePhase.Config ? (
                                <Button
                                    onClick={handleStartExecution}
                                    disabled={
                                        !isConnected
                                        || !address
                                        || isRefreshing
                                        || !resumeAnalysis
                                        || resumeAnalysis.readyCount === 0
                                    }
                                    size="sm"
                                    className="tempo-btn-primary cursor-pointer"
                                >
                                    Continue execution
                                </Button>
                            ) : null}
                            <Button
                                variant="outline"
                                onClick={handleRefreshStatus}
                                disabled={isRefreshing || executingTransactionStatus === ExecutionStepStatus.active}
                                size="sm"
                                className="tempo-btn-secondary cursor-pointer"
                            >
                                {isRefreshing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                {isRefreshing ? 'Refreshing…' : 'Refresh status'}
                            </Button>
                            <Button
                                variant="outline"
                                disabled={!canCloseModal}
                                onClick={() => onOpenChange(false)}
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
