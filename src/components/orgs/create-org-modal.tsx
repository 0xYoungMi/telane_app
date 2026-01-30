"use client"

import React from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"

interface CreateOrgModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    onSubmit: (e: React.FormEvent, data: { name: string; slug: string }) => Promise<void>
    isCreating: boolean
}

export function CreateOrgModal({ open, onOpenChange, onSubmit, isCreating }: CreateOrgModalProps) {
    const [name, setName] = React.useState('')

    // Reset form when modal closes
    React.useEffect(() => {
        if (!open) {
            setName('')
        }
    }, [open])

    if (!open) return null

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        // Auto-generate slug from name to satisfy the interface required by Header
        // The backend CreateOrganizationPayload only requires name optionally, 
        // but the Header component expects a slug in the callback.
        const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'org'

        await onSubmit(e, { name, slug })
    }

    return (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm flex items-center justify-center z-50">
            <Card className="w-full max-w-md tempo-popover shadow-none">
                <CardHeader className="py-1 px-4">
                    <CardTitle className="tempo-text-card-title">Create Organization</CardTitle>
                    <CardDescription className="tempo-text-body">Enter your organization name to get started</CardDescription>
                </CardHeader>
                <CardContent className="py-4 px-4 tempo-t-border rounded-t-xl">
                    <form onSubmit={handleSubmit} className="space-y-6">
                        <div className="space-y-4 pt-2">
                            <Label htmlFor="name" className="tempo-text-field-label tempo-mono">Organization Name</Label>
                            <Input
                                id="name"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                placeholder="e.g. Acme Corp"
                                disabled={isCreating}
                                required
                                autoFocus
                                className="h-10 rounded-md border tempo-border bg-background text-sm focus-visible:ring-1 focus-visible:ring-ring"
                            />
                        </div>
                        <div className="flex justify-end gap-3 pt-2">
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={() => onOpenChange(false)}
                                disabled={isCreating}
                                className="h-9 px-4 tempo-text-action hover:bg-muted/50"
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                disabled={isCreating || !name.trim()}
                                className="h-9 px-4 tempo-text-action tempo-btn-primary"
                            >
                                {isCreating ? 'Creating...' : 'Create'}
                            </Button>
                        </div>
                    </form>
                </CardContent>
            </Card>
        </div>
    )
}
