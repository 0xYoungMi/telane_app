"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Organization } from "@/lib/api/org"
import { useWalletBindStore } from "@/stores/use-wallet-bind-store"
import { useOrgStore } from "@/stores/use-org-store"

interface OnboardingModalProps {
    onOrganizationCreated: (org: Organization) => void
}

export function OnboardingModal({ onOrganizationCreated }: OnboardingModalProps) {
    const { createAndSetOrganization } = useOrgStore()
    const { openBindModal } = useWalletBindStore()
    const [isCreating, setIsCreating] = useState(false)
    const [showCreateForm, setShowCreateForm] = useState(false)
    const [formData, setFormData] = useState({
        name: '',
        slug: ''
    })

    const handleCreateClick = () => {
        setShowCreateForm(true)
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()

        if (!formData.name.trim() || !formData.slug.trim()) {
            return
        }

        setIsCreating(true)
        try {
            // 使用统一的创建组织流程
            const newOrg = await createAndSetOrganization({
                name: formData.name.trim(),
                slug: formData.slug.trim()
            })

            console.log('Successfully created organization:', newOrg)
            // 调用回调通知创建成功
            onOrganizationCreated(newOrg)
            openBindModal(newOrg.id)
            // 重置表单并关闭
            setShowCreateForm(false)
            setFormData({ name: '', slug: '' })
        } catch (error) {
            console.error('Failed to create organization:', error)
            // TODO: Show error message to user
        } finally {
            setIsCreating(false)
        }
    }

    const handleInputChange = (field: 'name' | 'slug', value: string) => {
        setFormData(prev => ({
            ...prev,
            [field]: value
        }))
    }

    if (showCreateForm) {
        return (
            <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
                <Card className="w-full max-w-md">
                    <CardHeader>
                        <CardTitle className="text-2xl">Create Organization</CardTitle>
                        <CardDescription>Enter your organization details</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form onSubmit={handleSubmit} className="space-y-4">
                            <div className="space-y-2">
                                <Label htmlFor="name">Organization Name</Label>
                                <Input
                                    id="name"
                                    value={formData.name}
                                    onChange={(e) => handleInputChange('name', e.target.value)}
                                    placeholder="Enter organization name"
                                    disabled={isCreating}
                                    required
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="slug">Organization Slug</Label>
                                <Input
                                    id="slug"
                                    value={formData.slug}
                                    onChange={(e) => handleInputChange('slug', e.target.value)}
                                    placeholder="acme-labs"
                                    disabled={isCreating}
                                    required
                                />
                                <p className="text-xs text-muted-foreground">
                                    Lowercase, numbers and hyphens only (min 3 characters)
                                </p>
                            </div>
                            <div className="flex space-x-2">
                                <Button type="submit" disabled={isCreating} className="flex-1">
                                    {isCreating ? 'Creating...' : 'Create'}
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setShowCreateForm(false)}
                                    disabled={isCreating}
                                    className="flex-1"
                                >
                                    Cancel
                                </Button>
                            </div>
                        </form>
                    </CardContent>
                </Card>
            </div>
        )
    }

    return (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
            <Card className="w-full max-w-md">
                <CardHeader>
                    <CardTitle className="text-2xl">Welcome to Payrun</CardTitle>
                    <CardDescription>Create or join an organization to get started</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <Button className="w-full" onClick={handleCreateClick}>
                        Create Organization
                    </Button>
                    <Button variant="outline" className="w-full" onClick={() => {
                        console.log("Join Organization clicked")
                        // TODO: Implement join organization
                    }}>
                        Join Organization
                    </Button>
                </CardContent>
            </Card>
        </div>
    )
}
