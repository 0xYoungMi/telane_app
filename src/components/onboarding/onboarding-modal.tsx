"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { CheckIcon, Loader2, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { createOrganization, joinOrganization } from "@/lib/api/org"
import { useConnect, useConnectors } from "wagmi"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle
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
    const [joinTarget, setJoinTarget] = useState('')
    const [isSubmitting, setIsSubmitting] = useState(false)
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
            setJoinTarget('')
        } catch {
            setOrgSetupState(OrgSetupState.CreateFailed)
        }
    }

    const handleJoinOrg = () => {
        setOrgSetupState(OrgSetupState.Applying)
    }

    const handleConfirmJoin = async () => {
        setOrgSetupState(OrgSetupState.Applying)
        setIsSubmitting(true)

        try {
            await joinOrganization({ slugOrName: joinTarget })
            setOrgSetupState(OrgSetupState.Applyed)
            setJoinTarget('')
            setIsSubmitting(false)
        } catch (error) {
            const errorStatus = (error as { status?: number; code?: number; response?: { status?: number } }).status
                ?? (error as { code?: number }).code
                ?? (error as { response?: { status?: number } }).response?.status

            setIsSubmitting(false)
            if (errorStatus === 404) {
                setOrgSetupState(OrgSetupState.ApplyNotFound)
                return
            }
            setOrgSetupState(OrgSetupState.ApplyFailed)
        }
    }

    const handleRetryOrgSetup = () => {
        setIsSubmitting(false)
        setJoinTarget('')
        setOrgSetupState(OrgSetupState.Idle)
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
            <DialogContent showCloseButton={false}>
                <DialogHeader>
                    <DialogTitle>Onboarding</DialogTitle>
                    <DialogDescription>
                        Complete the onboarding steps below.
                    </DialogDescription>
                </DialogHeader>
                <Card className="border-muted shadow-none">
                    <CardContent className="py-4">
                        <div className="flex flex-col gap-6 md:flex-row">
                            <div className="space-y-4 flex-1">
                                {onboardingSteps.map((step, index) => {
                                    const status = getStepStatus(step.key)
                                    const isActive = status === 'active'
                                    const isCompleted = status === 'completed'
                                    const isFailed = status === 'failed'
                                    const textTone = isFailed
                                        ? "text-destructive"
                                        : isActive
                                            ? "text-primary"
                                            : isCompleted
                                                ? "text-foreground"
                                                : "text-muted-foreground"

                                    return (
                                        <div key={step.key} className="flex gap-4">
                                            <div className="flex flex-col items-center">
                                                <div
                                                    className={`flex h-8 w-8 items-center justify-center rounded-full border ${isFailed
                                                        ? "border-destructive text-destructive"
                                                        : isActive
                                                            ? "border-primary text-primary"
                                                            : isCompleted
                                                                ? "border-primary text-primary"
                                                                : "border-muted text-muted-foreground"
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
                                                    <div className="mt-2 h-10 w-px bg-border" />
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
                                                                    <p>Please choose to create a new organization or join an existing one.</p>
                                                                    <div className="flex flex-col gap-2 sm:flex-row">
                                                                        <Button onClick={handleCreateOrg}>Create Organization</Button>
                                                                        <Button variant="outline" onClick={handleJoinOrg}>Join Organization</Button>
                                                                    </div>
                                                                </>
                                                            )}
                                                            {orgSetupState === OrgSetupState.Creating && (
                                                                <p>Creating organization…</p>
                                                            )}
                                                            {orgSetupState === OrgSetupState.Applying && (
                                                                isSubmitting
                                                                    ? (<p>Placeholder: Applying to join organization...</p>)
                                                                    : (<div className="space-y-3">
                                                                        <p>Placeholder: Please enter organization name or slug.</p>
                                                                        <Input
                                                                            value={joinTarget}
                                                                            placeholder="Organization name or slug"
                                                                            onChange={(event) => setJoinTarget(event.target.value)}
                                                                        />
                                                                        <Button onClick={handleConfirmJoin}>Confirm Join</Button>
                                                                    </div>)
                                                            )}
                                                            {orgSetupState === OrgSetupState.CreateFailed && (
                                                                <div className="space-y-3">
                                                                    <p>Organization creation failed</p>
                                                                    <Button onClick={handleRetryOrgSetup}>Retry</Button>
                                                                </div>
                                                            )}
                                                            {orgSetupState === OrgSetupState.ApplyNotFound && (
                                                                <div className="space-y-3">
                                                                    <p>Organization not found, please check the name or slug</p>
                                                                    <Input
                                                                        value={joinTarget}
                                                                        placeholder="Organization name or slug"
                                                                        onChange={(event) => setJoinTarget(event.target.value)}
                                                                    />
                                                                    <Button onClick={handleConfirmJoin}>Rejoin</Button>
                                                                </div>
                                                            )}
                                                            {orgSetupState === OrgSetupState.ApplyFailed && (
                                                                <div className="space-y-3">
                                                                    <p>Failed to join organization</p>
                                                                    <Button onClick={handleRetryOrgSetup}>Retry</Button>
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
                                                                    <p>Please create a Passkey for future transaction signing.</p>
                                                                    <Button onClick={handlePasskeySignupClick}>Create Passkey</Button>
                                                                </div>
                                                            )}
                                                            {passkeyState === PasskeyState.Creating && (
                                                                <div className="space-y-3">
                                                                    <p>Please complete Passkey creation in the system dialog…</p>
                                                                    <Button disabled>Creating…</Button>
                                                                </div>
                                                            )}
                                                            {passkeyState === PasskeyState.CreateFailed && (
                                                                <div className="space-y-3">
                                                                    <p>Passkey creation failed or was cancelled</p>
                                                                    <Button onClick={handlePasskeySignupClick}>Retry Create Passkey</Button>
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}
                                            </div>
                                        </div>
                                    )
                                })}
                                <div className="mt-6 space-y-3 rounded-lg border border-muted p-4">
                                    <p className="text-sm text-muted-foreground">
                                        {isOnboardingCompleted
                                            ? `Will auto-close in ${onboardingCountdown}s`
                                            : 'Can be closed after completing all steps'}
                                    </p>
                                    <Button
                                        onClick={handleFinish}
                                        disabled={!isOnboardingCompleted}
                                        className="w-full"
                                    >
                                        Close Now
                                    </Button>
                                </div>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            </DialogContent>
        </Dialog>
    )
}
