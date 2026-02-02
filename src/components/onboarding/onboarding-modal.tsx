"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { CheckIcon, Loader2, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { JoinOrgModal } from "@/components/orgs/join-org-modal"
import { createOrganization } from "@/lib/api/org"
import { useConnect, useConnectors } from "wagmi"
import {
    Dialog,
    DialogContent,
} from "@/components/ui/dialog"

enum OnboardingStep {
    OrgSetup = 'org_setup',
    PasskeySetup = 'passkey_setup',
}

enum OrgSetupState {
    Idle = 'idle',
    Creating = 'creating',
    Created = 'created',
    CreateFailed = 'create_failed',
    Applying = 'applying',
    Applyed = 'applyed',
    ApplyFailed = 'apply_failed',
    ApplyNotFound = 'apply_not_found',
}

enum PasskeyState {
    Idle = 'idle',
    Creating = 'creating',
    Created = 'created',
    CreateFailed = 'create_failed',
}

// enum OnboardingFailure {
//     OrgCreate = 'org_create',
//     OrgJoin = 'org_join',
//     PasskeySetup = 'passkey_setup',
// }

const onboardingSteps: Array<{
    key: OnboardingStep
    title: string
    description: string
}> = [
        {
            key: OnboardingStep.OrgSetup,
            title: 'Organization Setup',
            description: 'Complete organization initialization: create a new organization or join an existing one',
        },
        {
            key: OnboardingStep.PasskeySetup,
            title: 'Create Passkey',
            description: 'Set up a Passkey for transaction signing',
        },
    ]

export interface OnboardingModalProps {
    open: boolean
    onClose: () => void
    onFinished: () => void
}

export function OnboardingModal({ open, onClose, onFinished }: OnboardingModalProps) {
    const connect = useConnect()
    const connectors = useConnectors()
    const webAuthnConnector = useMemo(
        () => connectors.find((connector) => connector.id === 'webAuthn'),
        [connectors],
    )
    const [orgSetupState, setOrgSetupState] = useState<OrgSetupState>(OrgSetupState.Idle)
    const [passkeyState, setPasskeyState] = useState<PasskeyState>(PasskeyState.Idle)
    const [onboardingCountdown, setOnboardingCountdown] = useState(60)
    const onboardingTimerRef = useRef<number | null>(null)
    const onboardingCountdownRef = useRef(60)
    const [showJoinOrgModal, setShowJoinOrgModal] = useState(false)
    const isOnboardingCompleted = useMemo(
        () => (orgSetupState === OrgSetupState.Created || orgSetupState === OrgSetupState.Applyed)
            && passkeyState === PasskeyState.Created,
        [orgSetupState, passkeyState]
    )

    const getStepStatus = (stepKey: OnboardingStep) => {
        if (stepKey === OnboardingStep.OrgSetup) {
            switch (orgSetupState) {
                case OrgSetupState.Creating:
                case OrgSetupState.Applying:
                    return 'active'
                case OrgSetupState.Created:
                case OrgSetupState.Applyed:
                    return 'completed'
                case OrgSetupState.CreateFailed:
                case OrgSetupState.ApplyFailed:
                case OrgSetupState.ApplyNotFound:
                    return 'failed'
                case OrgSetupState.Idle:
                default:
                    return 'idle'
            }
        }
        if (stepKey === OnboardingStep.PasskeySetup) {
            switch (passkeyState) {
                case PasskeyState.Created:
                    return 'completed'
                case PasskeyState.Creating:
                    return 'active'
                case PasskeyState.CreateFailed:
                    return 'failed'
                case PasskeyState.Idle:
                default:
                    return 'idle'
            }
        }

    }

    const handleCreateOrg = async () => {
        setOrgSetupState(OrgSetupState.Creating)
        try {
            await createOrganization({})
            setOrgSetupState(OrgSetupState.Created)
        } catch {
            setOrgSetupState(OrgSetupState.CreateFailed)
        }
    }

    const handleJoinOrg = () => {
        setShowJoinOrgModal(true)
    }

    const handleJoinSuccess = () => {
        setOrgSetupState(OrgSetupState.Applyed)
    }

    const handlePasskeySignupClick = useCallback(async () => {
        if (!webAuthnConnector || connect.isPending) {
            setPasskeyState(PasskeyState.CreateFailed)
            return
        }
        setPasskeyState(PasskeyState.Creating)
        try {
            await connect.mutateAsync({
                connector: webAuthnConnector,
                capabilities: { type: 'sign-up' },
            })
            setPasskeyState(PasskeyState.Created)
        } catch (error) {
            console.error(error)
            setPasskeyState(PasskeyState.CreateFailed)
        }
    }, [connect, webAuthnConnector])

    const handleFinish = useCallback(() => {
        onFinished()
        onClose()
    }, [onFinished, onClose])

    useEffect(() => {
        if (!open || !isOnboardingCompleted) {
            if (onboardingTimerRef.current) {
                window.clearInterval(onboardingTimerRef.current)
                onboardingTimerRef.current = null
            }
            onboardingCountdownRef.current = 60
            return
        }

        onboardingCountdownRef.current = 60
        if (onboardingTimerRef.current) {
            window.clearInterval(onboardingTimerRef.current)
        }
        window.setTimeout(() => {
            setOnboardingCountdown(onboardingCountdownRef.current)
        }, 0)
        onboardingTimerRef.current = window.setInterval(() => {
            onboardingCountdownRef.current -= 1
            setOnboardingCountdown(onboardingCountdownRef.current)
        }, 1000)

        return () => {
            if (onboardingTimerRef.current) {
                window.clearInterval(onboardingTimerRef.current)
                onboardingTimerRef.current = null
            }
        }
    }, [isOnboardingCompleted, open])

    useEffect(() => {
        if (!isOnboardingCompleted) return
        if (onboardingCountdown > 0) return
        if (onboardingTimerRef.current) {
            window.clearInterval(onboardingTimerRef.current)
            onboardingTimerRef.current = null
        }
        handleFinish()
    }, [onboardingCountdown, isOnboardingCompleted, handleFinish])


    if (!open) return null

    return (
        <Dialog open={open}>
            <DialogContent showCloseButton={false} className="p-0 border-none bg-transparent shadow-none max-w-none w-full">
                <Card className="w-full max-w-none tempo-popover shadow-none">
                    <CardHeader className="py-1 px-4">
                        <CardTitle className="tempo-text-card-title">Onboarding</CardTitle>
                        <CardDescription className="tempo-text-body">
                            Complete the onboarding steps below.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="py-4 px-4 tempo-t-border rounded-t-xl">
                        <div className="flex flex-col gap-6 md:flex-row">
                            <div className="space-y-4 flex-1">
                                {onboardingSteps.map((step, index) => {
                                    const status = getStepStatus(step.key)
                                    const isActive = status === 'active'
                                    const isCompleted = status === 'completed'
                                    const isFailed = status === 'failed'
                                    const textTone = isFailed
                                        ? "tempo-status-error"
                                        : isActive || isCompleted
                                            ? "text-[var(--tempo-fg)]"
                                            : "tempo-muted"

                                    return (
                                        <div key={step.key} className="flex gap-4">
                                            <div className="flex flex-col items-center">
                                                <div
                                                    className={`flex h-8 w-8 items-center justify-center rounded-full ${isFailed
                                                        ? "border border-[var(--tempo-error)] tempo-status-error"
                                                        : isActive || isCompleted
                                                            ? "border border-[var(--tempo-fg)] text-[var(--tempo-fg)]"
                                                            : "tempo-border tempo-muted"
                                                        }`}
                                                >
                                                    {isActive && <Loader2 className="h-4 w-4 animate-spin" />}
                                                    {isCompleted && <CheckIcon className="h-4 w-4" />}
                                                    {isFailed && <XIcon className="h-4 w-4" />}
                                                    {!isActive && !isCompleted && !isFailed && (
                                                        <span className="text-sm font-semibold">{index + 1}</span>
                                                    )}
                                                </div>
                                                {index < onboardingSteps.length - 1 && (
                                                    <div className="mt-2 h-10 w-px bg-[var(--tempo-border)]" />
                                                )}
                                            </div>
                                            <div className="flex-1 space-y-1">
                                                <div className={`text-sm font-semibold ${textTone}`}>
                                                    {step.title}
                                                </div>
                                                <div className={`text-sm ${textTone}`}>
                                                    {step.description}
                                                </div>
                                                {step.key === OnboardingStep.OrgSetup
                                                    && orgSetupState !== OrgSetupState.Created
                                                    && orgSetupState !== OrgSetupState.Applyed && (
                                                        <div className="mt-3 space-y-4">
                                                            {orgSetupState === OrgSetupState.Idle && (
                                                                <>
                                                                    <p className="tempo-text-body">Please choose to create a new organization or join an existing one.</p>
                                                                    <div className="flex flex-col gap-2 sm:flex-row">
                                                                        <Button onClick={handleCreateOrg} className="h-9 px-4 tempo-btn-primary tempo-text-action cursor-pointer">Create Organization</Button>
                                                                        <Button variant="outline" onClick={handleJoinOrg} className="h-9 px-4 tempo-btn-secondary tempo-text-action cursor-pointer">Join Organization</Button>
                                                                    </div>
                                                                </>
                                                            )}
                                                            {orgSetupState === OrgSetupState.Creating && (
                                                                <p className="tempo-text-body">Creating organization…</p>
                                                            )}
                                                            {orgSetupState === OrgSetupState.CreateFailed && (
                                                                <div className="space-y-3">
                                                                    <p className="tempo-text-body">Organization creation failed</p>
                                                                    <Button variant="outline" onClick={() => setOrgSetupState(OrgSetupState.Idle)} className="h-9 px-4 tempo-btn-secondary tempo-text-action cursor-pointer">Retry</Button>
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}
                                                {step.key === OnboardingStep.PasskeySetup
                                                    && (orgSetupState === OrgSetupState.Created || orgSetupState === OrgSetupState.Applyed)
                                                    && passkeyState !== PasskeyState.Created && (
                                                        <div className="mt-3 space-y-4">
                                                            {passkeyState === PasskeyState.Idle && (
                                                                <div className="space-y-3">
                                                                    <p className="tempo-text-body">Please create a Passkey for future transaction signing.</p>
                                                                    <Button onClick={handlePasskeySignupClick} className="h-9 px-4 tempo-btn-primary tempo-text-action cursor-pointer">Create Passkey</Button>
                                                                </div>
                                                            )}
                                                            {passkeyState === PasskeyState.Creating && (
                                                                <div className="space-y-3">
                                                                    <p className="tempo-text-body">Please complete Passkey creation in the system dialog…</p>
                                                                    <Button disabled className="h-9 px-4 tempo-btn-primary tempo-text-action">Creating…</Button>
                                                                </div>
                                                            )}
                                                            {passkeyState === PasskeyState.CreateFailed && (
                                                                <div className="space-y-3">
                                                                    <p className="tempo-text-body">Passkey creation failed or was cancelled</p>
                                                                    <Button variant="outline" onClick={handlePasskeySignupClick} className="h-9 px-4 tempo-btn-secondary tempo-text-action cursor-pointer">Retry Create Passkey</Button>
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}
                                            </div>
                                        </div>
                                    )
                                })}
                                <div className="mt-6 space-y-3 rounded-lg border tempo-border p-4">
                                    <p className="tempo-text-body">
                                        {isOnboardingCompleted
                                            ? `Will auto-close in ${onboardingCountdown}s`
                                            : 'Can be closed after completing all steps'}
                                    </p>
                                    <Button
                                        onClick={handleFinish}
                                        disabled={!isOnboardingCompleted}
                                        className="w-full h-9 px-4 tempo-btn-primary tempo-text-action cursor-pointer"
                                    >
                                        Close Now
                                    </Button>
                                </div>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            </DialogContent>
            <JoinOrgModal open={showJoinOrgModal} onOpenChange={setShowJoinOrgModal} onSuccess={handleJoinSuccess} />
        </Dialog>
    )
}
