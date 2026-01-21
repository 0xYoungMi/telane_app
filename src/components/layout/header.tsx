"use client"

import { useCallback, useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { createClient } from "@/lib/supabase/client"
import { Organization } from "@/lib/api/org"
import { useWalletBindStore } from "@/stores/use-wallet-bind-store"
import { useOrgStore } from "@/stores/use-org-store"
import { resetAllZustandStores } from "@/stores/reset-stores"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { ConnectButton } from "@rainbow-me/rainbowkit"

interface HeaderProps {
    organizations?: Organization[]
}

export function Header({ organizations = [] }: HeaderProps) {
    const router = useRouter()
    const { currentOrgId, setCurrentOrgId, createAndSetOrganization } = useOrgStore()
    const { openBindModal } = useWalletBindStore()

    // 创建组织相关状态
    const [showCreateForm, setShowCreateForm] = useState(false)
    const [isCreating, setIsCreating] = useState(false)
    const [formData, setFormData] = useState({
        name: '',
        slug: ''
    })

    const handleLogout = async () => {
        const supabase = createClient()
        await supabase.auth.signOut()
        resetAllZustandStores()
        router.replace('/login')
    }

    const handleOrgChange = useCallback((orgId: string) => {
        setCurrentOrgId(orgId)
    }, [setCurrentOrgId])

    // 处理创建组织表单输入
    const handleInputChange = (field: 'name' | 'slug', value: string) => {
        setFormData(prev => ({
            ...prev,
            [field]: value
        }))
    }

    // 处理创建组织表单提交
    const handleCreateSubmit = async (e: React.FormEvent) => {
        e.preventDefault()

        if (!formData.name.trim() || !formData.slug.trim()) {
            return
        }

        setIsCreating(true)
        try {
            const newOrg = await createAndSetOrganization({
                name: formData.name.trim(),
                slug: formData.slug.trim()
            })

            openBindModal(newOrg.id)

            // 重置表单并关闭
            setShowCreateForm(false)
            setFormData({ name: '', slug: '' })
        } catch (error) {
            console.error('Failed to create organization:', error)
        } finally {
            setIsCreating(false)
        }
    }

    const currentOrg = organizations.find(org => org.id === currentOrgId)

    return (
        <>
            <header className="h-16 bg-background border-b border-border flex items-center justify-between px-6">
                <div className="flex items-center">
                    <h1 className="text-lg font-medium text-foreground">Payrun</h1>
                    <div className="ml-4 flex items-center">
                        {organizations.length > 0 && (
                            <>
                                <Select value={currentOrgId || ""} onValueChange={handleOrgChange}>
                                    <SelectTrigger className="w-48">
                                        <SelectValue placeholder="Select organization" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {organizations.map((org) => (
                                            <SelectItem key={org.id} value={org.id}>
                                                {org.name}
                                            </SelectItem>
                                        ))}
                                        <div className="px-2 py-1.5 border-t">
                                            <Button
                                                variant="ghost"
                                                className="w-full justify-start text-sm"
                                                onClick={() => setShowCreateForm(true)}
                                            >
                                                + Create Organization
                                            </Button>
                                        </div>
                                    </SelectContent>
                                </Select>
                                {currentOrg && (
                                    <div className="ml-3 text-sm text-muted-foreground">
                                        {currentOrg.slug}
                                    </div>
                                )}
                            </>
                        )}
                        {organizations.length === 0 && (
                            <>
                                <span className="ml-2 text-sm text-muted-foreground">No Organization</span>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    className="ml-2"
                                    onClick={() => setShowCreateForm(true)}
                                >
                                    Create
                                </Button>
                            </>
                        )}
                    </div>
                </div>
                <div className="flex items-center space-x-4">
                    <ConnectButton accountStatus="avatar" chainStatus="icon" showBalance={false} />
                    <Button variant="outline" size="sm" onClick={handleLogout}>
                        Logout
                    </Button>
                    <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
                        <span className="text-sm font-medium text-primary">U</span>
                    </div>
                </div>
            </header>

            {/* 创建组织弹窗 */}
            {showCreateForm && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
                    <Card className="w-full max-w-md">
                        <CardHeader>
                            <CardTitle className="text-xl">Create Organization</CardTitle>
                            <CardDescription>Enter your organization details</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <form onSubmit={handleCreateSubmit} className="space-y-4">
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
                                <div className="flex space-x-2 pt-2">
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
            )}
        </>
    )
}
