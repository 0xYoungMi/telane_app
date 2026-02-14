"use client"

import React from "react"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Loader2 } from "lucide-react"
import { fetchOrganizationBySlug, submitJoinRequest, OrganizationLookupResponse } from "@/lib/api/org"
import { useOrgStore } from "@/stores/use-org-store"

interface JoinOrgModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    onSuccess?: () => void
}

export const LookupStatus = {
    Idle: 'idle',
    Loading: 'loading',
    Found: 'found',
    NotFound: 'not_found',
    Error: 'error',
} as const

export type LookupStatus =
    typeof LookupStatus[keyof typeof LookupStatus]

export function JoinOrgModal({ open, onOpenChange, onSuccess }: JoinOrgModalProps) {
    const { organizationsLoaded } = useOrgStore()
    const [slug, setSlug] = React.useState('')
    const [lookupStatus, setLookupStatus] = React.useState<LookupStatus>(LookupStatus.Idle)
    const [orgPreview, setOrgPreview] = React.useState<OrganizationLookupResponse | null>(null)
    const [relationStatus, setRelationStatus] = React.useState<'none' | 'member' | 'pending'>('none')
    const [message, setMessage] = React.useState('')
    const [isSubmitting, setIsSubmitting] = React.useState(false)

    // Reset form when modal closes
    React.useEffect(() => {
        if (!open) {
            setSlug('')
            setMessage('')
            setLookupStatus(LookupStatus.Idle)
            setOrgPreview(null)
            setRelationStatus('none')
            setIsSubmitting(false)
        }
    }, [open])

    const performLookup = async (targetSlug: string) => {
        setLookupStatus(LookupStatus.Loading)
        setRelationStatus('none')
        try {
            const org = await fetchOrganizationBySlug(targetSlug)
            if (org) {
                setOrgPreview(org)
                if (!org.joinEligibility.canRequestJoin) {
                    if (org.joinEligibility.reason === 'already_member') {
                        setRelationStatus('member')
                    } else if (org.joinEligibility.reason === 'request_pending') {
                        setRelationStatus('pending')
                    } else {
                        setRelationStatus('none')
                    }
                    setLookupStatus(LookupStatus.Found)
                    return
                }
                setRelationStatus('none')
                setLookupStatus(LookupStatus.Found)
            } else {
                setLookupStatus(LookupStatus.NotFound)
            }
        } catch (err: unknown) {
            // Check for 404
            const error = err as { response?: { status?: number }; status?: number }
            if (error?.response?.status === 404 || error?.status === 404) {
                setLookupStatus(LookupStatus.NotFound)
            } else {
                setLookupStatus(LookupStatus.Error)
            }
        }
    }

    const handleSlugChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value
        setSlug(val)

        // Any input change should clear previous lookup results/messages immediately
        setLookupStatus(LookupStatus.Idle)
        setOrgPreview(null)
        setRelationStatus('none')

        // Validate slug format: org_ + 16 hex chars
        const slugRegex = /^org_[0-9a-f]{16}$/
        if (slugRegex.test(val) && lookupStatus !== LookupStatus.Loading) {
            performLookup(val)
        }
    }

    const handleJoin = async () => {
        if (lookupStatus !== LookupStatus.Found || !orgPreview) return
        if (!orgPreview.joinEligibility.canRequestJoin) return
        if (relationStatus !== 'none') return // Should be blocked by UI, but double check
        if (message.length > 200) return

        setIsSubmitting(true)
        try {
            await submitJoinRequest(orgPreview.id, {
                message: message || undefined
            })
            onSuccess?.()
            onOpenChange(false)
        } catch (err) {
            console.error('Failed to submit join request:', err)
            setIsSubmitting(false)
            setLookupStatus(LookupStatus.Idle)
            setOrgPreview(null)
        }
    }

    const isInputDisabled = lookupStatus === LookupStatus.Loading || isSubmitting || !organizationsLoaded
    const isMessageInvalid = message.length > 200
    const canRequestJoin = orgPreview?.joinEligibility?.canRequestJoin ?? false
    const isSubmitDisabled = lookupStatus !== LookupStatus.Found || isSubmitting || isMessageInvalid || relationStatus !== 'none' || !organizationsLoaded || !canRequestJoin

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent showCloseButton={false} className="p-0 border-none bg-transparent shadow-none max-w-none w-full">
                <DialogTitle className="sr-only">Join Organization</DialogTitle>
                <DialogDescription className="sr-only">
                    Enter organization slug and submit a join request.
                </DialogDescription>
                <Card className="w-full max-w-none tempo-popover shadow-none gap-0">
                    <CardHeader className="px-6 pb-5">
                        <CardTitle className="tempo-text-card-title">Join Organization</CardTitle>
                        <CardDescription className="tempo-text-body">
                            Enter the organization slug to request access.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="px-6 pb-0 tempo-t-border rounded-t-xl">
                        <div>
                            <div className="pt-6">
                                <Label htmlFor="identifier" className="tempo-text-field-label">Organization Slug</Label>
                                <div className="relative mt-2">
                                    <Input
                                        id="identifier"
                                        value={slug}
                                        onChange={handleSlugChange}
                                        disabled={isInputDisabled}
                                        placeholder="e.g. org_a3f9c2d4e8b17a2c"
                                        autoFocus
                                        className="h-9 text-[13px] tempo-border shadow-none pr-8"
                                    />
                                    {lookupStatus === 'loading' && (
                                        <div className="absolute right-3 top-2.5">
                                            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                                        </div>
                                    )}
                                </div>

                                {lookupStatus === 'found' && orgPreview && (
                                    <div className="mt-4">
                                        <div className="flex items-start justify-between gap-2">
                                            <div>
                                                <div className="text-[13px] font-semibold">{orgPreview.name}</div>
                                                <div className="text-[11px] tempo-muted tempo-mono mt-1">{orgPreview.slug}</div>
                                            </div>

                                            {relationStatus === 'member' && (
                                                <div className="text-[11px] font-medium tempo-status-success">Member</div>
                                            )}
                                            {relationStatus === 'pending' && (
                                                <div className="text-[11px] font-medium tempo-status-warning">Pending</div>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {lookupStatus === 'not_found' && (
                                    <p className="text-[11px] tempo-muted mt-3">Organization not found</p>
                                )}
                                {lookupStatus === 'error' && (
                                    <p className="text-[11px] tempo-muted mt-3">Lookup failed. Check the slug and try again.</p>
                                )}
                                {relationStatus === 'member' && (
                                    <p className="text-[11px] tempo-muted mt-3">You already have access to this organization.</p>
                                )}
                                {relationStatus === 'pending' && (
                                    <p className="text-[11px] tempo-muted mt-3">Join request already submitted and pending approval.</p>
                                )}
                                {lookupStatus === 'found' && orgPreview?.joinEligibility.reason === 'plan_free' && (
                                    <p className="text-[11px] tempo-muted mt-3">This organization is on Free plan and does not accept join requests.</p>
                                )}
                            </div>

                            <div className="tempo-divider-dashed -mx-6 my-6" />

                            <div className="pb-6">
                                <Label htmlFor="message" className="tempo-text-field-label">Request Message (Optional)</Label>
                                <textarea
                                    id="message"
                                    value={message}
                                    onChange={(e) => setMessage(e.target.value)}
                                    disabled={isSubmitting || lookupStatus !== LookupStatus.Found || relationStatus !== 'none' || !canRequestJoin}
                                    placeholder="Add a message to your request..."
                                    className="mt-2 flex min-h-[80px] w-full rounded-md tempo-border bg-background px-3 py-2 text-[13px] shadow-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                                />
                                <div className="mt-2 flex justify-between items-center text-[11px] tempo-muted">
                                    <span>
                                        {message.length > 200 ? 'Message too long' : ''}
                                    </span>
                                    <span>
                                        {message.length} / 200
                                    </span>
                                </div>
                            </div>
                        </div>
                    </CardContent>
                    <CardFooter className="tempo-t-border rounded-t-xl px-6 pt-6">
                        <div className="flex justify-end gap-3 w-full">
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={() => onOpenChange(false)}
                                disabled={isSubmitting}
                                className="h-8 px-3 tempo-text-action hover:bg-muted/50"
                            >
                                Cancel
                            </Button>
                            <Button
                                onClick={handleJoin}
                                disabled={isSubmitDisabled}
                                className="h-8 px-3 tempo-text-action tempo-btn-primary"
                            >
                                {isSubmitting ? 'Requesting...' : 'Request Access'}
                            </Button>
                        </div>
                    </CardFooter>
                </Card>
            </DialogContent>
        </Dialog>
    )
}
