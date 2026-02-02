"use client"

import React from "react"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Loader2 } from "lucide-react"
import { fetchOrganizationBySlug, submitJoinRequest, listMyJoinRequests, Organization } from "@/lib/api/org"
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
    const { organizations, organizationsLoaded } = useOrgStore()
    const [slug, setSlug] = React.useState('')
    const [lookupStatus, setLookupStatus] = React.useState<LookupStatus>(LookupStatus.Idle)
    const [orgPreview, setOrgPreview] = React.useState<Omit<Organization, 'role'> | null>(null)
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

                // 1. Check Membership (Local)
                // Use fail-close logic: Only trust 'not member' if organizations are loaded.
                // If loaded and found in list -> Member.
                if (organizationsLoaded && organizations?.some(o => o.id === org.id)) {
                    setRelationStatus('member')
                    setLookupStatus(LookupStatus.Found)
                    return
                }

                // 2. Check Pending Request (Remote)
                try {
                    const { items } = await listMyJoinRequests()
                    const pendingReq = items.find(r => r.orgId === org.id && r.status === 'pending')
                    if (pendingReq) {
                        setRelationStatus('pending')
                    } else {
                        setRelationStatus('none')
                    }
                    setLookupStatus(LookupStatus.Found)
                } catch (err) {
                    console.error('Failed to check join requests:', err)
                    // If we can't check requests, we shouldn't allow join to proceed blindly
                    setLookupStatus(LookupStatus.Error)
                }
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

        // If user is typing, we might need to reset previous states
        if (lookupStatus !== LookupStatus.Idle && lookupStatus !== LookupStatus.Loading) {
            setLookupStatus(LookupStatus.Idle)
            setOrgPreview(null)
        }

        // Validate slug format: org_ + 16 hex chars
        const slugRegex = /^org_[0-9a-f]{16}$/
        if (slugRegex.test(val) && lookupStatus !== LookupStatus.Loading) {
            performLookup(val)
        }
    }

    const handleJoin = async () => {
        if (lookupStatus !== LookupStatus.Found || !orgPreview) return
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
    const isSubmitDisabled = lookupStatus !== LookupStatus.Found || isSubmitting || isMessageInvalid || relationStatus !== 'none' || !organizationsLoaded

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent showCloseButton={false} className="p-0 border-none bg-transparent shadow-none max-w-none w-full">
                <Card className="w-full max-w-none tempo-popover shadow-none">
                    <CardHeader className="py-1 px-4">
                        <CardTitle className="tempo-text-card-title">Join Organization</CardTitle>
                        <CardDescription className="tempo-text-body">Enter the organization identifier to request access</CardDescription>
                    </CardHeader>
                    <CardContent className="py-4 px-4 tempo-t-border rounded-t-xl">
                        <div className="space-y-6">
                            <div className="space-y-4 pt-2">
                                <Label htmlFor="identifier" className="tempo-text-field-label">Organization Slug</Label>
                                <div className="relative">
                                    <Input
                                        id="identifier"
                                        value={slug}
                                        onChange={handleSlugChange}
                                        disabled={isInputDisabled}
                                        placeholder="e.g. org_a3f9c2d4e8b17a2c"
                                        autoFocus
                                        className="h-10 rounded-md border tempo-border bg-background text-sm focus-visible:ring-1 focus-visible:ring-ring pr-8"
                                    />
                                    {lookupStatus === 'loading' && (
                                        <div className="absolute right-3 top-2.5">
                                            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                                        </div>
                                    )}
                                </div>

                                {/* Preview Area */}
                                {lookupStatus === 'found' && orgPreview && (
                                    <div className="rounded-md border border-dashed p-3 bg-muted/30">
                                        <div className="flex justify-between items-start gap-2">
                                            <div>
                                                <div className="text-sm font-medium">{orgPreview.name}</div>
                                                <div className="text-xs text-muted-foreground mt-1 font-mono">{orgPreview.slug}</div>
                                            </div>

                                            {relationStatus === 'member' && (
                                                <div className="text-[11px] font-medium text-[var(--tempo-success)] bg-[var(--tempo-success)]/10 px-2 py-1 rounded-2xl">
                                                    Already a member
                                                </div>
                                            )}
                                            {relationStatus === 'pending' && (
                                                <div className="text-[11px] font-medium text-[var(--tempo-warning)] bg-[var(--tempo-warning)]/10 px-2 py-1 rounded-2xl">
                                                    Request pending
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* Error States */}
                                {lookupStatus === 'not_found' && (
                                    <p className="text-[11px] text-muted-foreground">Organization not found</p>
                                )}
                                {lookupStatus === 'error' && (
                                    <p className="text-[11px] text-muted-foreground">Something went wrong. Please try again.</p>
                                )}

                                {/* Message Input - Only show if joinable */}
                                {relationStatus === 'none' && (
                                    <div className="space-y-2">
                                        <Label htmlFor="message" className="tempo-text-field-label">Request Message (Optional)</Label>
                                        <textarea
                                            id="message"
                                            value={message}
                                            onChange={(e) => setMessage(e.target.value)}
                                            disabled={isSubmitting}
                                            placeholder="Add a message to your request..."
                                            className="flex min-h-[80px] w-full rounded-md border tempo-border bg-background px-3 py-2 text-sm focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                                        />
                                        <div className="flex justify-between items-center text-[11px] text-muted-foreground">
                                            <span>
                                                {message.length > 200 ? 'Message too long' : ''}
                                            </span>
                                            <span>
                                                {message.length} / 200
                                            </span>
                                        </div>
                                    </div>
                                )}
                            </div>

                            <div className="flex justify-end gap-3 pt-2">
                                <Button
                                    type="button"
                                    variant="ghost"
                                    onClick={() => onOpenChange(false)}
                                    disabled={isSubmitting}
                                    className="h-9 px-4 tempo-text-action hover:bg-muted/50"
                                >
                                    Cancel
                                </Button>
                                <Button
                                    onClick={handleJoin}
                                    disabled={isSubmitDisabled}
                                    className="h-9 px-4 tempo-text-action tempo-btn-primary"
                                >
                                    {isSubmitting ? 'Requesting...' : 'Request Access'}
                                </Button>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            </DialogContent>
        </Dialog>
    )
}
