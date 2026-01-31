"use client"

import React from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Loader2 } from "lucide-react"
import { fetchOrganizationBySlug, submitJoinRequest, Organization } from "@/lib/api/org"

interface JoinOrgModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
}

type LookupStatus = 'idle' | 'loading' | 'found' | 'not_found' | 'error'

export function JoinOrgModal({ open, onOpenChange }: JoinOrgModalProps) {
    const [slug, setSlug] = React.useState('')
    const [lookupStatus, setLookupStatus] = React.useState<LookupStatus>('idle')
    const [orgPreview, setOrgPreview] = React.useState<Organization | null>(null)
    const [message, setMessage] = React.useState('')
    const [isSubmitting, setIsSubmitting] = React.useState(false)

    // Reset form when modal closes
    React.useEffect(() => {
        if (!open) {
            setSlug('')
            setMessage('')
            setLookupStatus('idle')
            setOrgPreview(null)
            setIsSubmitting(false)
        }
    }, [open])

    if (!open) return null

    const performLookup = async (targetSlug: string) => {
        setLookupStatus('loading')
        try {
            const org = await fetchOrganizationBySlug(targetSlug)
            if (org) {
                setOrgPreview(org)
                setLookupStatus('found')
            } else {
                setLookupStatus('not_found')
            }
        } catch (err: unknown) {
            // Check for 404
            const error = err as { response?: { status?: number }; status?: number }
            if (error?.response?.status === 404 || error?.status === 404) {
                setLookupStatus('not_found')
            } else {
                setLookupStatus('error')
            }
        }
    }

    const handleSlugChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value
        setSlug(val)

        // If user is typing, we might need to reset previous states
        if (lookupStatus !== 'idle' && lookupStatus !== 'loading') {
            setLookupStatus('idle')
            setOrgPreview(null)
        }

        // Validate slug format: org_ + 16 hex chars
        const slugRegex = /^org_[0-9a-f]{16}$/
        if (slugRegex.test(val) && lookupStatus !== 'loading') {
            performLookup(val)
        }
    }

    const handleJoin = async () => {
        if (lookupStatus !== 'found' || !orgPreview) return
        if (message.length > 200) return

        setIsSubmitting(true)
        try {
            await submitJoinRequest(orgPreview.id, {
                message: message || undefined
            })
            onOpenChange(false)
        } catch (err) {
            console.error('Failed to submit join request:', err)
            setIsSubmitting(false)
            setLookupStatus('idle')
            setOrgPreview(null)
        }
    }

    const isInputDisabled = lookupStatus === 'loading' || isSubmitting
    const isMessageInvalid = message.length > 200
    const isSubmitDisabled = lookupStatus !== 'found' || isSubmitting || isMessageInvalid

    return (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm flex items-center justify-center z-50">
            <Card className="w-full max-w-md tempo-popover shadow-none">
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
                                    <div className="text-sm font-medium">{orgPreview.name}</div>
                                    <div className="text-xs text-muted-foreground mt-1 font-mono">{orgPreview.slug}</div>
                                </div>
                            )}

                            {/* Error States */}
                            {lookupStatus === 'not_found' && (
                                <p className="text-[11px] text-muted-foreground">Organization not found</p>
                            )}
                            {lookupStatus === 'error' && (
                                <p className="text-[11px] text-muted-foreground">Something went wrong. Please try again.</p>
                            )}

                            {/* Message Input */}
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
        </div>
    )
}
