"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card"
import { JoinOrgModal } from "@/components/orgs/join-org-modal"
import { createOrganization } from "@/lib/api/org"
import { useConnect, useConnectors } from "wagmi"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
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
    SigningIn = 'signing_in',
    SignInFailed = 'sign_in_failed',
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
            description: 'Create a new organization or join an existing one.',
        },
        {
            key: OnboardingStep.PasskeySetup,
            title: 'Passkey Setup',
            description: 'Create or connect a Passkey for signing.',
        },
    ]

export interface OnboardingModalProps {
    open: boolean
    onClose: () => void
    onFinished: () => void | Promise<void>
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
                case PasskeyState.SigningIn:
                case PasskeyState.Creating:
                    return 'active'
                case PasskeyState.SignInFailed:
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

    const handlePasskeySignInClick = useCallback(async () => {
        if (!webAuthnConnector || connect.isPending) {
            setPasskeyState(PasskeyState.SignInFailed)
            return
        }
        setPasskeyState(PasskeyState.SigningIn)
        try {
            await connect.mutateAsync({
                connector: webAuthnConnector,
                capabilities: { selectAccount: true, type: 'sign-in' },
            })
            setPasskeyState(PasskeyState.Created)
        } catch (error) {
            console.error(error)
            setPasskeyState(PasskeyState.SignInFailed)
        }
    }, [connect, webAuthnConnector])

    const handleFinish = useCallback(async () => {
        try {
            await onFinished()
        } finally {
            onClose()
        }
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
        void handleFinish()
    }, [onboardingCountdown, isOnboardingCompleted, handleFinish])


    if (!open) return null

    return (
        <Dialog open={open}>
            <DialogContent showCloseButton={false} className="p-0 border-none bg-transparent shadow-none max-w-none w-full">
                <DialogTitle className="sr-only">Onboarding</DialogTitle>
                <DialogDescription className="sr-only">
                    Complete the required onboarding steps.
                </DialogDescription>
                <Card className="w-full max-w-none tempo-popover shadow-none gap-0">
                    <CardHeader className="px-6 pb-6">
                        <CardTitle className="tempo-text-card-title">Onboarding</CardTitle>
                        <CardDescription className="tempo-text-body">
                            Complete the required steps to continue.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="px-6 py-6 tempo-t-border rounded-t-xl">
                        <div>
                            {onboardingSteps.map((step, index) => {
                                const status = getStepStatus(step.key)
                                const isActive = status === 'active'
                                const isCompleted = status === 'completed'
                                const isFailed = status === 'failed'
                                const statusText = isFailed
                                    ? 'Failed'
                                    : isCompleted
                                        ? 'Completed'
                                        : isActive
                                            ? 'In progress'
                                            : 'Pending'
                                const statusTone = isFailed
                                    ? "tempo-status-error"
                                    : isCompleted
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
                                            </div>
                                            <div className={`text-[12px] font-medium whitespace-nowrap ${statusTone}`}>
                                                {statusText}
                                            </div>
                                        </div>

                                        {step.key === OnboardingStep.OrgSetup
                                            && orgSetupState !== OrgSetupState.Created
                                            && orgSetupState !== OrgSetupState.Applyed && (
                                                <div className="mt-3 space-y-3">
                                                    {orgSetupState === OrgSetupState.Idle && (
                                                        <>
                                                            <p className="tempo-text-body">Choose to create or join an organization.</p>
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
                                                            <p className="tempo-text-body">Organization creation failed.</p>
                                                            <Button variant="outline" onClick={() => setOrgSetupState(OrgSetupState.Idle)} className="h-9 px-4 tempo-btn-secondary tempo-text-action cursor-pointer">Retry</Button>
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        {step.key === OnboardingStep.PasskeySetup
                                            && (orgSetupState === OrgSetupState.Created || orgSetupState === OrgSetupState.Applyed)
                                            && passkeyState !== PasskeyState.Created && (
                                                <div className="mt-3 space-y-3">
                                                    {passkeyState === PasskeyState.Idle && (
                                                        <div className="space-y-3">
                                                            <p className="tempo-text-body">Create a new Passkey or connect an existing one.</p>
                                                            <div className="flex flex-col gap-2 sm:flex-row">
                                                                <Button onClick={handlePasskeySignupClick} className="h-9 px-4 tempo-btn-primary tempo-text-action cursor-pointer">Create Passkey</Button>
                                                                <Button variant="outline" onClick={handlePasskeySignInClick} className="h-9 px-4 tempo-btn-secondary tempo-text-action cursor-pointer">Connect Passkey</Button>
                                                            </div>
                                                        </div>
                                                    )}
                                                    {passkeyState === PasskeyState.Creating && (
                                                        <div className="space-y-3">
                                                            <p className="tempo-text-body">Complete Passkey creation in the system dialog…</p>
                                                            <Button disabled className="h-9 px-4 tempo-btn-primary tempo-text-action">Creating…</Button>
                                                        </div>
                                                    )}
                                                    {passkeyState === PasskeyState.SigningIn && (
                                                        <div className="space-y-3">
                                                            <p className="tempo-text-body">Complete Passkey connection in the system dialog…</p>
                                                            <Button disabled className="h-9 px-4 tempo-btn-primary tempo-text-action">Connecting…</Button>
                                                        </div>
                                                    )}
                                                    {passkeyState === PasskeyState.CreateFailed && (
                                                        <div className="space-y-3">
                                                            <p className="tempo-text-body">Passkey creation failed or was cancelled.</p>
                                                            <Button variant="outline" onClick={handlePasskeySignupClick} className="h-9 px-4 tempo-btn-secondary tempo-text-action cursor-pointer">Retry Create Passkey</Button>
                                                        </div>
                                                    )}
                                                    {passkeyState === PasskeyState.SignInFailed && (
                                                        <div className="space-y-3">
                                                            <p className="tempo-text-body">Passkey connection failed or was cancelled.</p>
                                                            <Button variant="outline" onClick={handlePasskeySignInClick} className="h-9 px-4 tempo-btn-secondary tempo-text-action cursor-pointer">Retry Connect Passkey</Button>
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        {index < onboardingSteps.length - 1 && (
                                            <div className="my-6 -mx-6 tempo-divider-dashed" />
                                        )}
                                    </div>
                                )
                            })}

                        </div>
                    </CardContent>
                    <CardFooter className="tempo-t-border rounded-t-xl px-6 pt-6">
                        <div className="flex flex-col gap-2 items-start md:flex-row md:items-center md:justify-between w-full">
                            <p className="tempo-text-body">
                                {isOnboardingCompleted
                                    ? `Auto-closing in ${onboardingCountdown}s`
                                    : 'Complete all steps to close'}
                            </p>
                            <Button
                                onClick={handleFinish}
                                disabled={!isOnboardingCompleted}
                                className="h-8 px-4 tempo-btn-primary tempo-text-action cursor-pointer mt-1 md:mt-0"
                            >
                                Close Now
                            </Button>
                        </div>
                    </CardFooter>
                </Card>
            </DialogContent>
            <JoinOrgModal open={showJoinOrgModal} onOpenChange={setShowJoinOrgModal} onSuccess={handleJoinSuccess} />
        </Dialog>
    )
}
