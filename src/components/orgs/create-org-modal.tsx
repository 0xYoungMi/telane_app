"use client"

import React from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { createOrganization } from "@/lib/api/org"
import { useOrgStore } from "@/stores/use-org-store"

interface CreateOrgModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
}

function validateOrgName(value: string): string | null {
    const trimmed = value.trim()
    if (trimmed.length < 6 || trimmed.length > 40) {
        return 'Organization name must be between 6 and 40 characters'
    }
    if (!/^[A-Za-z0-9 _-]+$/.test(trimmed)) {
        return 'Organization name can only contain letters, digits, spaces, hyphens, and underscores'
    }
    return null
}

export function CreateOrgModal({ open, onOpenChange }: CreateOrgModalProps) {
    const [name, setName] = React.useState('')
    const [isCreating, setIsCreating] = React.useState(false)
    const { refreshOrganizations, setCurrentOrgId } = useOrgStore()

    // Reset form when modal closes
    React.useEffect(() => {
        if (!open) {
            setName('')
            setIsCreating(false)
        }
    }, [open])

    if (!open) return null

    const error = validateOrgName(name)

    const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setName(e.target.value)
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()

        if (error) {
            return
        }

        setIsCreating(true)
        try {
            const trimmed = name.trim()
            const org = await createOrganization({ name: trimmed })
            await refreshOrganizations()
            setCurrentOrgId(org.id)
            // On success, close modal and reset form
            onOpenChange(false)
            setName('')
        } catch (err) {
            // Optionally: handle error UI
            // For now, just log
            console.error('Failed to create organization:', err)
        } finally {
            setIsCreating(false)
        }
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
                            <Label htmlFor="name" className="tempo-text-field-label">Organization Name</Label>
                            <Input
                                id="name"
                                value={name}
                                onChange={handleNameChange}
                                placeholder="e.g. Payrun Corp"
                                disabled={isCreating}
                                autoFocus
                                className="h-10 rounded-md border tempo-border bg-background text-sm focus-visible:ring-1 focus-visible:ring-ring"
                            />
                            {error && (
                                <p className="text-[11px] tempo-status-error">{error}</p>
                            )}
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
                                disabled={isCreating || !name || !!error}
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
