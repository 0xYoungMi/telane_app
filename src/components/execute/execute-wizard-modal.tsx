"use client"

import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { CheckIcon, Loader2 } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"
import { useOrgStore } from "@/stores/use-org-store"
import { useConnection } from "wagmi"
import { useConnectModal } from "@rainbow-me/rainbowkit"
import { useWalletBindStore } from "@/stores/use-wallet-bind-store"
import { hasBoundWallet } from "@/lib/api/org"
import { executeRun } from "@/lib/api/runs"
import {
    createTempoIntent,
    getAccessKeyAuthorization,
    getRegistrationOptions,
    registerPasskey,
    verifyTempoAssertion,
} from "@/lib/api/passkey"
import type {
    AuthenticationResponseJSON,
    AuthenticatorTransportFuture,
    RegistrationResponseJSON,
} from "@simplewebauthn/types"
import { arrayBufferToBase64url, base64urlToArrayBuffer } from "@/lib/helpers"
import { checkTempoAccessKeyOnChain } from "@/lib/chain/tempo"
import { Hex } from "viem"

interface ExecuteWizardModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    runId: string
}

type WizardStepStatus = 'pending' | 'active' | 'completed'
// type AccessKeyStatus = 'idle' | 'checking' | 'unauthorized' | 'authorized' | 'error'
type PasskeyAccountStatus = 'idle' | 'checking' | 'missing' | 'ready' | 'error'
type IntentStatus = 'idle' | 'loading' | 'ready' | 'error'
type AssertionStatus = 'idle' | 'signing' | 'failed' | 'verified'


enum ExecSignTempoStage {
    Passkey = 'passkey',     // 设备级：Passkey 创建与注册（仅在需要时）
    Signature = 'signature',   // 执行级：使用 passkey 对本次执行/交易签名
}


enum PasskeyStatus {
    Idle = 'idle',
    Creating = 'creating',
    Failed = 'failed',
    Completed = 'completed',
}

enum SignatureStatus {
    Signing = 'signing',
    Failed = 'failed',
    Completed = 'completed',
    NeedToCreatePasskey = 'need_to_create_passkey',
}

export const EXEC_SIGN_CONFIG = {
    // Step 3A
    nonTempo: {
        description: 'Sign and submit transaction with wallet',
    },

    // Step 3B
    tempo: {
        /**
         * Step 3B-B：设备级 Passkey
         * 只有在 WebAuthn 失败时才会进入
         */
        passkey: {
            missingOnDevice: {
                text: 'No passkey available on this device',
                ctaLabel: 'Create Passkey',
                helper: 'Create a passkey on this device to continue.',
                loadingLabel: 'Creating passkey…',
            },
        },

        /**
         * Step 3B-C：执行级签名
         * 真正触发 navigator.credentials.get
         */
        signature: {
            ready: {
                text: 'Confirm passkey to sign execution',
                ctaLabel: 'Confirm with Passkey',
                helper: 'Use your device passkey to authorize this execution.',
                loadingLabel: 'Waiting for confirmation…',
            },
        },
    },
} as const

const EXECUTE_WIZARD_STEPS_CONFIG = [
    {
        key: 'wallet',
        title: 'Wallet Check',
        description: 'Check wallet connection and binding',
    },
    {
        key: 'execute_run',
        title: 'Execute Run',
        description: 'Submit executeRun and move run into executing',
    },
    {
        key: 'exec_sign',
        title: 'Execution Authorization & Signature',
        description: 'Prepare authorization and signature for execution',
    },
    {
        key: 'report_finalize',
        title: 'Report & Finalize',
        description: 'Report txHash/receipt and finalize execution (pending)',
    },
] as const

export const buildInitialSteps = () =>
    EXECUTE_WIZARD_STEPS_CONFIG.map((step, index) => ({
        ...step,
        status: index === 0 ? ('active' as WizardStepStatus) : ('pending' as WizardStepStatus),
    }))

// const TEMPO_CHAIN_ID = 42431

const raw = process.env.NEXT_PUBLIC_TEMPO_CHAIN_IDS
if (!raw || raw.trim() === '') {
    throw new Error('Environment variable NEXT_PUBLIC_TEMPO_CHAIN_IDS is required')
}

const ids = raw
    .split(',')
    .map((id) => {
        const trimmed = id.trim()
        const num = Number(trimmed)
        if (!Number.isInteger(num) || num <= 0) {
            throw new Error(`Invalid chain ID "${trimmed}" in NEXT_PUBLIC_TEMPO_CHAIN_IDS`)
        }
        return num
    })

if (ids.length === 0) {
    throw new Error('NEXT_PUBLIC_TEMPO_CHAIN_IDS parsed to empty set')
}

export const PASSKEY_REQUIRED_CHAIN_IDS = new Set(ids)


export function ExecuteWizardModal({ open, onOpenChange, runId }: ExecuteWizardModalProps) {
    const { currentOrgId } = useOrgStore()
    const { address, chainId } = useConnection()
    const isTempo = chainId != null && PASSKEY_REQUIRED_CHAIN_IDS.has(chainId)
    const { openConnectModal } = useConnectModal()
    const { openBindModal } = useWalletBindStore()
    const [walletBound, setWalletBound] = useState<boolean | null>(null)
    const [isCheckingWallet, setIsCheckingWallet] = useState(false)
    const [walletCheckError, setWalletCheckError] = useState<string | null>(null)
    const executeRunTriggeredRef = useRef(false)
    const [signatureStatus, setSignatureStatus] = useState<SignatureStatus | null>(null)
    const [passkeyStatus, setPasskeyStatus] = useState<PasskeyStatus | null>(null)


    const [execSignTempoStage, setExecSignTempoStage] = useState<ExecSignTempoStage | null>(null)
    const initialSteps = useMemo(() => buildInitialSteps(), [])
    const [steps, setSteps] = useState<Array<{
        key: string
        title: string
        description: string
        status: WizardStepStatus
    }>>(() => initialSteps)

    // Step 0（progress 0）：Modal 关闭时重置执行向导状态（非流程步骤）
    useEffect(() => {
        if (open) return
        executeRunTriggeredRef.current = false
        setWalletBound(null)
        setWalletCheckError(null)
        setIsCheckingWallet(false)
        setExecSignTempoStage(null)
        setSteps(buildInitialSteps())
    }, [open, initialSteps])

    // Step 1（progress 1）：钱包检查（自动）
    // 在 Modal 打开且 org/address/chainId 就绪时，检查钱包是否已绑定到当前组织
    // 不自动触发连接或绑定，仅更新状态与 Step UI
    useEffect(() => {
        let cancelled = false

        const runCheck = async () => {
            if (!open || !currentOrgId) return

            if (!address || !chainId) {
                setWalletBound(null)
                setWalletCheckError(null)
                setIsCheckingWallet(false)
                setSteps((prev) =>
                    prev.map((step) =>
                        step.key === 'wallet' ? { ...step, status: 'active' } : step
                    )
                )
                return
            }

            setIsCheckingWallet(true)
            setWalletCheckError(null)

            try {
                const bound = await hasBoundWallet(currentOrgId, chainId, address)
                if (cancelled) return
                setWalletBound(bound)
                setSteps((prev) =>
                    prev.map((step) =>
                        step.key === 'wallet'
                            ? { ...step, status: bound ? 'completed' : 'active' }
                            : step
                    )
                )
            } catch {
                if (cancelled) return
                setWalletBound(null)
                setWalletCheckError('Failed to check wallet binding')
                setSteps((prev) =>
                    prev.map((step) =>
                        step.key === 'wallet' ? { ...step, status: 'active' } : step
                    )
                )
            } finally {
                if (!cancelled) setIsCheckingWallet(false)
            }
        }

        runCheck()

        return () => {
            cancelled = true
        }
    }, [open, currentOrgId, address, chainId])

    // Step 2（progress 2）：自动提交 executeRun
    // 当 Step 1 完成后自动触发，仅执行一次（由 executeRunTriggeredRef 保证）
    // Tempo / 非 Tempo 在这里完成分流
    useEffect(() => {
        if (!open || executeRunTriggeredRef.current) return
        if (!address || !chainId) return

        const walletStep = steps.find((step) => step.key === 'wallet')
        const executeRunStep = steps.find((step) => step.key === 'execute_run')
        if (walletStep?.status !== 'completed' || executeRunStep?.status !== 'pending') return

        executeRunTriggeredRef.current = true
        setSteps((prev) =>
            prev.map((step) =>
                step.key === 'execute_run' ? { ...step, status: 'active' } : step
            )
        )

        const runExecute = async () => {
            try {
                await executeRun(runId, { walletAddress: address })
                if (isTempo) {
                    setExecSignTempoStage(ExecSignTempoStage.Signature)
                    setSignatureStatus(SignatureStatus.Signing)
                } else {
                    setSteps((prev) =>
                        prev.map((step) => {
                            if (step.key === 'execute_run') {
                                return { ...step, status: 'completed' }
                            }
                            if (step.key === 'exec_sign') {
                                return { ...step, status: 'completed' }
                            }
                            if (step.key === 'report_finalize') {
                                return { ...step, status: 'active' }
                            }
                            return step
                        })
                    )
                }
            } catch (error) {
                console.error('Failed to execute run:', error)
                setSteps((prev) =>
                    prev.map((step) =>
                        step.key === 'execute_run' ? { ...step, status: 'active' } : step
                    )
                )
            }
        }

        runExecute()
    }, [open, address, chainId, runId, steps, isTempo])

    // Step 3B-A：签名部分
    useEffect(() => {
        if (!open || !isTempo) return
        if (execSignTempoStage !== ExecSignTempoStage.Signature) return
        if (!address || !chainId || !currentOrgId) return
        switch (signatureStatus) {

            case SignatureStatus.NeedToCreatePasskey:
                //todo 明确因为credential.get出错了，没有passkey 
                setExecSignTempoStage(ExecSignTempoStage.Passkey)
                setPasskeyStatus(PasskeyStatus.Idle)
                break
            case SignatureStatus.Failed:
                // todo 这里是用户决绝签名或其他错误，可以显示retry
                break
            case SignatureStatus.Completed:
                // todo 
                // 这里进入Step4
                break
            case SignatureStatus.Signing:
            default:
                //todo 显示正在签名，等待用户签名
                break
        }

    }, [open, isTempo, steps, execSignTempoStage, address, chainId, currentOrgId, signatureStatus])


    // Step 3B-A：Passkey 部分
    useEffect(() => {
        if (!open || !isTempo) return
        if (execSignTempoStage !== ExecSignTempoStage.Passkey) return
        if (!address || !chainId || !currentOrgId) return

        switch (passkeyStatus) {
            case PasskeyStatus.Creating:
                //todo 这里创建的逻辑
                break
            case PasskeyStatus.Completed:
                //todo 回到access key检测流程, 但是不需要从头开始，只要从NeedsAuthorization开始即可
                setExecSignTempoStage(ExecSignTempoStage.Signature)
                setSignatureStatus(SignatureStatus.Signing)
                break
            case PasskeyStatus.Idle:
            default:
                //todo UI提示用户创建
                setPasskeyStatus(PasskeyStatus.Creating)
                break
        }

    }, [open, isTempo, steps, execSignTempoStage, address, chainId, currentOrgId, passkeyStatus])


    // Step 4（progress 4）：本文件暂未实现，仅 UI 占位
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Execute Run</DialogTitle>
                </DialogHeader>

                <div className="space-y-4">
                    {steps.map((step, index) => {
                        const isActive = step.status === 'active'
                        const isCompleted = step.status === 'completed'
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

                                    {index < steps.length - 1 && (
                                        <div className="mt-2 h-10 w-px bg-border" />
                                    )}
                                </div>
                                <div className="flex-1 space-y-1">
                                    <div className={`text-sm font-semibold ${textTone}`}>
                                        {step.title}
                                    </div>
                                    <div className={`text-sm ${textTone}`}>
                                        {step.key === 'wallet'
                                            ? isCheckingWallet
                                                ? 'Checking wallet binding'
                                                : !address || !chainId
                                                    ? 'Wallet not connected'
                                                    : walletBound === true
                                                        ? 'Wallet is bound'
                                                        : walletBound === false
                                                            ? 'Wallet not bound'
                                                            : walletCheckError ?? 'Check wallet connection and binding'
                                            : step.key === 'execute_run'
                                                ? step.description
                                                : step.key === 'exec_sign'
                                                    ? isTempo

                                                    : step.description}
                                    </div>
                                    {step.key === 'wallet' && (!address || !chainId) && (
                                        <div className="pt-2">
                                            <Button variant="outline" size="sm" onClick={() => openConnectModal?.()}>
                                                Connect Wallet
                                            </Button>
                                        </div>
                                    )}
                                    {step.key === 'wallet' && address && chainId && walletBound === false && (
                                        <div className="pt-2">
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                onClick={() => currentOrgId && openBindModal(currentOrgId)}
                                            >
                                                Bind / Switch Wallet
                                            </Button>
                                        </div>
                                    )}

                                </div>
                            </div>
                        )
                    })}
                </div>

                <div className="flex justify-end" />
            </DialogContent>
        </Dialog>
    )
}
