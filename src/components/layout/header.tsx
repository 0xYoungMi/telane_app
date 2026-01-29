"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Separator } from "@/components/ui/separator"
import { ChevronsUpDown, Check, PlusCircle, Building2, Fingerprint, LogOut, User, Copy, Settings } from "lucide-react"
import { cn } from "@/lib/utils"
import { createClient } from "@/lib/supabase/client"
import { Organization } from "@/lib/api/org"
import { useOrgStore } from "@/stores/use-org-store"
import { useAuth } from "@/components/auth/auth-provider"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { useConnection, useConnect, useDisconnect, useConnectors } from "wagmi"

interface HeaderProps {
    organizations?: Organization[]
}

export function Header({ organizations = [] }: HeaderProps) {
    const { currentOrgId, setCurrentOrgId } = useOrgStore()
    const { user } = useAuth()
    const { address, isConnected } = useConnection()
    const connect = useConnect()
    const disconnect = useDisconnect()
    const connectors = useConnectors()

    // Derive displayName and avatar from Supabase user metadata
    const displayName = user?.user_metadata?.name ?? user?.email ?? "User"
    const avatarUrl = user?.user_metadata?.picture ?? user?.user_metadata?.avatar_url ?? null
    const avatarFallback = displayName.slice(0, 2).toUpperCase()

    const webAuthnConnector = useMemo(
        () => connectors.find((connector) => connector.id === 'webAuthn'),
        [connectors],
    )
    const handlePasskeySignIn = async () => {
        if (!webAuthnConnector || connect.isPending) return
        try {
            await connect.mutateAsync({
                connector: webAuthnConnector,
                capabilities: { selectAccount: true, type: 'sign-in' },
            })
        } catch (error) {
            console.error(error)
        }
    }

    const handlePasskeySignUp = async () => {
        if (!webAuthnConnector || connect.isPending) return
        try {
            await connect.mutateAsync({
                connector: webAuthnConnector,
                capabilities: { type: 'sign-up' },
            })
        } catch (error) {
            console.error(error)
        }
    }


    const handlePasskeySignOut = () => {
        disconnect.mutate({
            connector: webAuthnConnector!,
        })
    }

    const formatAddress = (addr: string | undefined) => {
        if (!addr) return ''
        return `${addr.slice(0, 6)}…${addr.slice(-4)}`
    }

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
        disconnect.mutate()
    }
    useEffect(() => {
        if (connect.error) console.error(connect.error)
    }, [connect.error])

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

            // 重置表单并关闭
            setShowCreateForm(false)
            setFormData({ name: '', slug: '' })
        } catch (error) {
            console.error('Failed to create organization:', error)
        } finally {
            setIsCreating(false)
        }
    }

    const [orgOpen, setOrgOpen] = useState(false)
    const [passkeyOpen, setPasskeyOpen] = useState(false)
    const [accountOpen, setAccountOpen] = useState(false)
    const currentOrg = organizations.find(org => org.id === currentOrgId)

    return (
        <>
            <header className="h-16 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 border-b border-border flex items-center justify-between px-6 sticky top-0 z-50">
                <div className="flex items-center gap-4">
                    <div className="flex items-center gap-2 mr-2">
                        <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center">
                            <span className="text-primary-foreground font-bold text-base leading-none">P</span>
                        </div>
                        <h1 className="text-lg font-bold tracking-tight text-foreground hidden sm:block">Payrun</h1>
                    </div>

                    <Separator orientation="vertical" className="h-6" />

                    <Popover open={orgOpen} onOpenChange={setOrgOpen}>
                        <PopoverTrigger asChild>
                            <Button
                                variant="ghost"
                                size="sm"
                                role="combobox"
                                aria-expanded={orgOpen}
                                className="min-w-[200px] flex items-center justify-between gap-2 px-2 hover:bg-muted/50 h-10 transition-all rounded-lg"
                            >
                                <div className="flex items-center gap-3 overflow-hidden">
                                    <Avatar className="h-7 w-7 rounded-md border border-border/50 shrink-0">
                                        <AvatarFallback className="bg-primary/5 text-primary text-[10px] font-bold rounded-md">
                                            {currentOrg?.name?.slice(0, 2).toUpperCase() || <Building2 className="h-4 w-4" />}
                                        </AvatarFallback>
                                    </Avatar>
                                    <div className="flex flex-col items-start leading-none gap-1 overflow-hidden">
                                        <span className="text-sm font-semibold truncate">
                                            {currentOrg?.name || "Select Organization"}
                                        </span>
                                        {currentOrg && (
                                            <span className="text-[10px] text-muted-foreground font-mono truncate">
                                                {currentOrg.slug}
                                            </span>
                                        )}
                                    </div>
                                </div>
                                <ChevronsUpDown className="ml-1 h-4 w-4 shrink-0 opacity-50" />
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-[280px] p-0 shadow-xl border-border/50" align="start">
                            <Command className="rounded-lg">
                                <CommandInput placeholder="Search organization..." className="h-10" />
                                <CommandList>
                                    <CommandEmpty>No organization found.</CommandEmpty>
                                    <CommandGroup heading="Organizations">
                                        {organizations.map((org) => (
                                            <CommandItem
                                                key={org.id}
                                                onSelect={() => {
                                                    handleOrgChange(org.id)
                                                    setOrgOpen(false)
                                                }}
                                                className="flex items-center gap-3 py-2 cursor-pointer"
                                            >
                                                <Avatar className="h-8 w-8 rounded-md border border-border/40 shrink-0">
                                                    <AvatarFallback className="bg-primary/5 text-primary text-[10px] font-bold rounded-md">
                                                        {org.name.slice(0, 2).toUpperCase()}
                                                    </AvatarFallback>
                                                </Avatar>
                                                <div className="flex flex-col flex-1 overflow-hidden">
                                                    <span className="text-sm font-medium truncate">{org.name}</span>
                                                    <span className="text-[10px] text-muted-foreground truncate font-mono">{org.slug}</span>
                                                </div>
                                                <Check
                                                    className={cn(
                                                        "ml-auto h-4 w-4 text-primary transition-opacity",
                                                        currentOrgId === org.id ? "opacity-100" : "opacity-0"
                                                    )}
                                                />
                                            </CommandItem>
                                        ))}
                                    </CommandGroup>
                                </CommandList>
                                <CommandSeparator />
                                <CommandList>
                                    <CommandGroup>
                                        <CommandItem
                                            onSelect={() => {
                                                setShowCreateForm(true)
                                                setOrgOpen(false)
                                            }}
                                            className="cursor-pointer py-2 text-primary hover:text-primary-foreground hover:bg-primary transition-colors"
                                        >
                                            <PlusCircle className="mr-2 h-4 w-4" />
                                            <span>Create New Organization</span>
                                        </CommandItem>
                                    </CommandGroup>
                                </CommandList>
                            </Command>
                        </PopoverContent>
                    </Popover>
                </div>
                <div className="flex items-center space-x-3">
                    {/* Passkey Identity UI */}
                    <Popover open={passkeyOpen} onOpenChange={setPasskeyOpen}>
                        <PopoverTrigger asChild>
                            {isConnected ? (
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-10 px-3 flex items-center gap-2 border-primary/20 bg-primary/5 hover:bg-primary/10 transition-colors rounded-lg group"
                                >
                                    <Fingerprint className="h-4 w-4 text-primary" />
                                    <span className="text-sm font-mono text-foreground font-medium">
                                        {formatAddress(address)}
                                    </span>
                                    <div className="px-1.5 py-0.5 rounded bg-primary/20 text-[10px] font-bold text-primary tracking-wider uppercase">
                                        Tempo
                                    </div>
                                    <ChevronsUpDown className="h-3 w-3 opacity-30 group-hover:opacity-100 transition-opacity" />
                                </Button>
                            ) : (
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-10 px-4 flex items-center gap-2 rounded-lg hover:bg-muted/50"
                                >
                                    <Fingerprint className="h-4 w-4 text-muted-foreground" />
                                    <span className="font-semibold text-sm">Passkey</span>
                                    <ChevronsUpDown className="h-3 w-3 opacity-30" />
                                </Button>
                            )}
                        </PopoverTrigger>
                        <PopoverContent className="w-72 p-0 shadow-2xl border-border/50" align="end">
                            <div className="p-4 border-b border-border/40 bg-muted/5">
                                <div className="flex items-center gap-3 mb-1">
                                    <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
                                        <Fingerprint className="h-6 w-6 text-primary" />
                                    </div>
                                    <div className="flex flex-col">
                                        <span className="text-sm font-bold">Execution Identity</span>
                                        <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-widest">WebAuthn / Passkey</span>
                                    </div>
                                </div>
                            </div>

                            <div className="p-2 space-y-1">
                                {isConnected ? (
                                    <>
                                        <div className="p-3 bg-muted/30 rounded-lg border border-border/40 space-y-2 mb-2">
                                            <div className="flex items-center justify-between">
                                                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Address</span>
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-6 w-6"
                                                    onClick={() => {
                                                        navigator.clipboard.writeText(address || "")
                                                        setPasskeyOpen(false)
                                                    }}
                                                >
                                                    <Copy className="h-3 w-3" />
                                                </Button>
                                            </div>
                                            <div className="text-xs font-mono break-all text-foreground/80 leading-relaxed">
                                                {address}
                                            </div>
                                            <div className="pt-2 border-t border-border/40 flex items-center justify-between">
                                                <span className="text-[10px] font-bold text-muted-foreground uppercase">Network</span>
                                                <div className="flex items-center gap-1.5">
                                                    <div className="w-1.5 h-1.5 rounded-full bg-green-500" />
                                                    <span className="text-xs font-bold text-foreground">Tempo</span>
                                                </div>
                                            </div>
                                        </div>

                                        <Button
                                            variant="ghost"
                                            className="w-full justify-start text-destructive hover:text-destructive hover:bg-destructive/10 h-10 font-medium"
                                            onClick={() => {
                                                handlePasskeySignOut()
                                                setPasskeyOpen(false)
                                            }}
                                        >
                                            <LogOut className="mr-2 h-4 w-4" />
                                            Disconnect Passkey
                                        </Button>
                                    </>
                                ) : (
                                    <div className="space-y-1">
                                        <div className="px-3 py-2 text-[11px] text-muted-foreground leading-snug mb-2">
                                            Passkeys are used to securely sign transactions on the Tempo network.
                                        </div>
                                        <Button
                                            variant="ghost"
                                            className="w-full justify-start h-11 hover:bg-primary/5 hover:text-primary transition-all group"
                                            onClick={() => {
                                                handlePasskeySignUp()
                                                setPasskeyOpen(false)
                                            }}
                                            disabled={connect.isPending}
                                        >
                                            <PlusCircle className="mr-2 h-4 w-4 opacity-50 group-hover:opacity-100" />
                                            <div className="flex flex-col items-start leading-tight">
                                                <span className="font-semibold">Create Passkey</span>
                                                <span className="text-[9px] text-muted-foreground group-hover:text-primary/70">Register a new identity</span>
                                            </div>
                                        </Button>
                                        <Button
                                            variant="ghost"
                                            className="w-full justify-start h-11 hover:bg-primary/5 hover:text-primary transition-all group"
                                            onClick={() => {
                                                handlePasskeySignIn()
                                                setPasskeyOpen(false)
                                            }}
                                            disabled={connect.isPending}
                                        >
                                            <Fingerprint className="mr-2 h-4 w-4 opacity-50 group-hover:opacity-100" />
                                            <div className="flex flex-col items-start leading-tight">
                                                <span className="font-semibold">Sign in with Passkey</span>
                                                <span className="text-[9px] text-muted-foreground group-hover:text-primary/70">Use existing credential</span>
                                            </div>
                                        </Button>
                                    </div>
                                )}
                            </div>
                        </PopoverContent>
                    </Popover>

                    <Separator orientation="vertical" className="h-6 mx-1" />

                    <div className="flex items-center space-x-2 pl-1">
                        <Popover open={accountOpen} onOpenChange={setAccountOpen}>
                            <PopoverTrigger asChild>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    className="flex items-center gap-2 px-2 hover:bg-muted/50 rounded-lg h-10 group"
                                >
                                    <Avatar className="h-8 w-8 rounded-full border border-border/20">
                                        {avatarUrl ? (
                                            <AvatarImage src={avatarUrl} alt={displayName} />
                                        ) : (
                                            <AvatarFallback className="bg-primary/10 text-primary text-sm font-bold">
                                                {avatarFallback}
                                            </AvatarFallback>
                                        )}
                                    </Avatar>
                                    <span className="text-sm font-semibold truncate max-w-[120px] hidden lg:block" title={displayName}>
                                        {displayName}
                                    </span>
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-56 p-0 shadow-xl border-border/50" align="end">
                                <div className="p-3 border-b border-border/40 bg-muted/5">
                                    <div className="flex items-center gap-3">
                                        <Avatar className="h-10 w-10 rounded-full border border-border/20">
                                            {avatarUrl ? (
                                                <AvatarImage src={avatarUrl} alt={displayName} />
                                            ) : (
                                                <AvatarFallback className="bg-primary/10 text-primary text-sm font-bold">
                                                    {avatarFallback}
                                                </AvatarFallback>
                                            )}
                                        </Avatar>
                                        <div className="flex flex-col">
                                            <span className="text-sm font-bold truncate" title={displayName}>{displayName}</span>
                                            {user?.email && (
                                                <span className="text-[10px] text-muted-foreground truncate" title={user.email}>
                                                    {user.email}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                                <div className="p-1">
                                    <Button variant="ghost" className="w-full justify-start h-9 text-sm text-muted-foreground" disabled>
                                        <User className="mr-2 h-4 w-4" />
                                        Profile
                                    </Button>
                                    <Button variant="ghost" className="w-full justify-start h-9 text-sm text-muted-foreground" disabled>
                                        <Settings className="mr-2 h-4 w-4" />
                                        Settings
                                    </Button>
                                </div>
                                <Separator className="my-0" />
                                <div className="p-1">
                                    <Button
                                        variant="ghost"
                                        className="w-full justify-start h-9 text-sm text-destructive hover:text-destructive hover:bg-destructive/10"
                                        onClick={() => {
                                            handleLogout()
                                            setAccountOpen(false)
                                        }}
                                    >
                                        <LogOut className="mr-2 h-4 w-4" />
                                        Log out
                                    </Button>
                                </div>
                            </PopoverContent>
                        </Popover>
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
