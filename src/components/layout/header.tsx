
"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Separator } from "@/components/ui/separator"
import { ChevronsUpDown, Check, PlusCircle, Fingerprint, LogOut, Copy, ChevronRight, Link } from "lucide-react"
import { cn } from "@/lib/utils"
import { createClient } from "@/lib/supabase/client"
import { Organization } from "@/lib/api/org"
import { useOrgStore } from "@/stores/use-org-store"
import { useAuth } from "@/components/auth/auth-provider"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { useConnection, useConnect, useDisconnect, useConnectors } from "wagmi"
import { Actions } from "wagmi/tempo"
import { tempoConfig } from "../wallet/wagmi.tempo.config"
import { formatUnits } from "viem"
import { useSupportedTokensStore } from '@/stores/use-supported-tokens-store'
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
    const { supportedTokens, loading: loadingTokens, } = useSupportedTokensStore()

    // Token balances state
    const [tokenBalances, setTokenBalances] = useState<Record<string, string | null>>({})
    const [loadingBalances, setLoadingBalances] = useState<Record<string, boolean>>({})
    const currentOrg = organizations.find(org => org.id === currentOrgId)
    useEffect(() => {
        if (
            isConnected === true &&
            passkeyOpen === true &&
            supportedTokens.length > 0
        ) {
            supportedTokens.forEach(token => {
                setLoadingBalances(prev => ({ ...prev, [token.id]: true }))

                Actions.token.getBalance(tempoConfig, {
                    account: address!,
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    token: token.address as any,
                })
                    .then(balance => {
                        setTokenBalances(prev => ({
                            ...prev,
                            [token.id]: balance.toString(),
                        }))
                    })
                    .catch(() => {
                        setTokenBalances(prev => ({ ...prev, [token.id]: null }))
                    })
                    .finally(() => {
                        setLoadingBalances(prev => ({ ...prev, [token.id]: false }))
                    })
            })
        }
    }, [address, isConnected, passkeyOpen, supportedTokens])

    return (
        <>
            <header className="sticky top-0 bg-background flex items-center justify-between px-[24px] min-[1240px]:px-[84px] pt-[36px] min-[1240px]:pt-[48px] min-h-16 select-none relative z-[1]">
                <div className="flex items-center gap-4">
                    <div className="flex items-center gap-2 mr-2">
                        <div className="h-8 w-8 rounded-sm bg-foreground flex items-center justify-center">
                            <span className="text-background font-bold text-sm leading-none">P</span>
                        </div>
                        <h1 className="text-base font-bold tracking-tight text-foreground hidden sm:block">Payrun</h1>
                    </div>

                    <Separator orientation="vertical" className="h-5 tempo-divider" />
                    {/* Organization Identity UI */}
                    <Popover open={orgOpen} onOpenChange={setOrgOpen}>
                        <PopoverTrigger asChild>
                            <Button
                                variant="ghost"
                                size="sm"
                                role="combobox"
                                aria-expanded={orgOpen}
                                className="min-w-[200px] flex items-center justify-between gap-2 px-2 hover:bg-transparent h-8 transition-colors rounded-md tempo-border"
                            >
                                <div className="flex items-center gap-3 overflow-hidden">

                                    <div className="px-1.5 py-0.5 rounded-sm tempo-border text-[10px] tempo-mono tempo-muted uppercase">
                                        {currentOrg?.name?.slice(0, 2).toUpperCase()}
                                    </div>
                                    <div className="flex flex-col items-start leading-none gap-1 overflow-hidden">
                                        <span className="text-sm tempo-mono font-medium truncate">
                                            {currentOrg?.name || "Select Organization"}
                                        </span>
                                        {/* {currentOrg && (
                                            <span className="text-[10px] tempo-muted tempo-mono truncate">
                                                {currentOrg.slug}
                                            </span>
                                        )} */}
                                    </div>
                                </div>
                                <ChevronsUpDown className="ml-1 h-4 w-4 shrink-0 opacity-50" />
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-[280px] p-0 tempo-popover shadow-none rounded-xl" align="start">
                            {/* Header Section */}
                            <div className="p-4 bg-background">
                                <div className="flex items-center gap-3">
                                    <div className="h-10 w-10 rounded-md tempo-border bg-background flex items-center justify-center">
                                        <div className="tempo-mono tempo-muted text-[10px] font-medium">
                                            {currentOrg?.name.slice(0, 2).toUpperCase() || "OR"}
                                        </div>
                                    </div>
                                    <div className="flex flex-col">
                                        <span className="text-sm font-bold truncate">{currentOrg?.name || "No Organization"}</span>
                                        {currentOrg?.slug && (
                                            <span className="text-[10px] tempo-mono tempo-muted truncate">{currentOrg.slug}</span>
                                        )}
                                        <span className="text-[10px] tempo-mono tempo-muted uppercase">Current organization</span>
                                    </div>
                                </div>
                            </div>

                            {/* Body Section */}
                            <div className="p-4 bg-background space-y-4 tempo-t-border rounded-t-xl">
                                {/* Organizations Section */}
                                <div className="space-y-2">
                                    <div className="space-y-1">
                                        {organizations.map((org) => (
                                            <div
                                                key={org.id}
                                                onClick={() => {
                                                    handleOrgChange(org.id)
                                                    setOrgOpen(false)
                                                }}
                                                className="flex items-center gap-3 py-1.5 cursor-pointer group"
                                            >
                                                <div className="flex flex-col flex-1 overflow-hidden">
                                                    <span className="text-sm font-medium truncate">{org.name}</span>
                                                    <span className="text-[10px] tempo-muted truncate tempo-mono">{org.slug}</span>
                                                </div>
                                                <Check
                                                    className={cn(
                                                        "ml-auto h-4 w-4 tempo-muted transition-opacity",
                                                        currentOrgId === org.id ? "opacity-100" : "opacity-0"
                                                    )}
                                                />
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {/* Actions Section */}
                                <div className="tempo-divider-dashed -mx-4" />
                                <div className="space-y-1">
                                    <Button
                                        variant="ghost"
                                        className="w-full justify-start h-9 px-2 text-foreground hover:text-foreground hover:bg-muted/60"
                                        onClick={() => {
                                            setShowCreateForm(true)
                                            setOrgOpen(false)
                                        }}
                                    >
                                        <PlusCircle className="mr-2 h-4 w-4 opacity-50 group-hover:opacity-100" />
                                        <span className="font-medium">Create New Organization</span>
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        className="w-full justify-start h-9 px-2 text-foreground hover:text-foreground hover:bg-muted/60"
                                        onClick={() => {
                                            // TODO: Implement join organization logic
                                            setOrgOpen(false)
                                        }}
                                    >
                                        <Link className="mr-2 h-4 w-4 opacity-50 group-hover:opacity-100" />
                                        <span className="font-medium">Join Organization</span>
                                    </Button>
                                </div>
                            </div>
                        </PopoverContent>
                    </Popover>
                </div>
                <div className="flex items-center space-x-2">
                    {/* Passkey Identity UI */}
                    <Popover open={passkeyOpen} onOpenChange={setPasskeyOpen}>
                        <PopoverTrigger asChild>
                            {isConnected ? (
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-8 px-3 flex items-center gap-2 rounded-md tempo-border bg-background hover:bg-transparent group"
                                >
                                    <Fingerprint className="h-4 w-4 text-foreground" />
                                    <span className="text-sm tempo-mono tempo-numeric font-medium">
                                        {formatAddress(address)}
                                    </span>
                                    <div className="px-1.5 py-0.5 rounded-sm tempo-border text-[10px] tempo-mono tempo-muted uppercase">
                                        Tempo
                                    </div>
                                    <ChevronsUpDown className="h-3 w-3 opacity-30 group-hover:opacity-100 transition-opacity" />
                                </Button>
                            ) : (
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-8 px-3 flex items-center gap-2 rounded-md hover:bg-transparent"
                                >
                                    <Fingerprint className="h-4 w-4 text-muted-foreground" />
                                    <span className="text-sm tempo-mono font-medium">Passkey</span>
                                    <ChevronsUpDown className="h-3 w-3 opacity-30" />
                                </Button>
                            )}
                        </PopoverTrigger>
                        <PopoverContent className="w-72 p-0 tempo-popover shadow-none rounded-xl " align="end">
                            {/* Header Section */}
                            <div className="p-4 bg-background">
                                <div className="flex items-center gap-3">
                                    <div className="h-10 w-10 rounded-full tempo-border bg-background flex items-center justify-center">
                                        <Fingerprint className="h-6 w-6 text-foreground" />
                                    </div>
                                    <div className="flex flex-col">
                                        <span className="text-sm font-bold">Execution Identity</span>
                                        <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-widest">WebAuthn / Passkey</span>
                                    </div>
                                </div>
                            </div>

                            {/* Body Section */}
                            <div className="p-4 bg-background tempo-t-border rounded-t-xl">
                                {isConnected ? (
                                    <div className="space-y-4">
                                        {/* Address Section */}
                                        <div className="space-y-2">
                                            <div className="flex items-center justify-between">
                                                <span className="text-[12px] tempo-numeric tempo-muted">Address</span>
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-4 w-4"
                                                    onClick={() => {
                                                        navigator.clipboard.writeText(address || "")
                                                        setPasskeyOpen(false)
                                                    }}
                                                >
                                                    <Copy className="h-3 w-3" />
                                                </Button>
                                            </div>
                                            <div className="text-[15px] tempo-numeric text-foreground/90 break-all leading-snug">
                                                {address}
                                            </div>
                                        </div>

                                        {/* Balances Section */}
                                        <div className="tempo-divider-dashed -mx-4" />
                                        <div className=" ">
                                            <div className="flex items-center mb-2">
                                                <span className="text-[12px] tempo-muted tempo-numeric">Balances</span>
                                            </div>
                                            <div className="space-y-1">
                                                {loadingTokens ? (
                                                    <span className="text-[10px] text-xs tempo-numeric tempo-muted">Loading…</span>
                                                ) : supportedTokens.length === 0 ? (
                                                    <span className="text-[10px] text-xs tempo-numeric tempo-muted">No supported tokens</span>
                                                ) : (
                                                    <div className=" ">
                                                        {supportedTokens.map(token => (
                                                            <div
                                                                key={token.id}
                                                                className="flex items-center justify-between text-xs"
                                                            >
                                                                <span className="text-[10px] tempo-numeric tempo-muted">
                                                                    {token.symbol}
                                                                </span>
                                                                {loadingBalances[token.id] ? (
                                                                    <span className="tempo-numeric tempo-muted">…</span>
                                                                ) : tokenBalances[token.id] != null ? (
                                                                    <span className="tempo-numeric font-medium text-foreground">
                                                                        {formatUnits(BigInt(tokenBalances[token.id] ?? 0), token.decimals)}
                                                                    </span>
                                                                ) : (
                                                                    <span className="tempo-numeric tempo-muted">--</span>
                                                                )}
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                        <div className="tempo-divider-dashed -mx-4">
                                        </div>
                                        {/* Network Section */}
                                        <div className="flex items-center justify-between">
                                            <span className="text-[12px] tempo-muted tempo-numeric">Network</span>
                                            <div className="flex items-center gap-1.5">
                                                <div className="w-1.5 h-1.5 rounded-full tempo-status-success" />
                                                <span className="text-xs font-bold text-foreground">Tempo</span>
                                            </div>
                                        </div>
                                        <div className="tempo-divider-dashed -mx-4" />
                                        <Button
                                            variant="ghost"
                                            className="w-full justify-start h-9 px-2 text-foreground hover:text-foreground hover:bg-muted/60"
                                            onClick={() => {
                                                handlePasskeySignOut()
                                                setPasskeyOpen(false)
                                            }}
                                        >
                                            <LogOut className="mr-2 h-4 w-4" />
                                            Disconnect Passkey
                                        </Button>
                                    </div>
                                ) : (
                                    <div className="space-y-4">
                                        {/* Description Section */}
                                        <div className="px-1 text-xs tempo-muted leading-snug">
                                            Passkeys are used to securely sign transactions on the Tempo network.
                                        </div>

                                        {/* Actions Section */}
                                        <div className="tempo-divider-dashed -mx-4" />
                                        <div className="space-y-1">
                                            <Button
                                                variant="ghost"
                                                className="w-full justify-start h-9 px-2 text-foreground hover:text-foreground hover:bg-muted/60"
                                                onClick={() => {
                                                    handlePasskeySignUp()
                                                    setPasskeyOpen(false)
                                                }}
                                                disabled={connect.isPending}
                                            >
                                                <PlusCircle className="mr-2 h-4 w-4 opacity-50 group-hover:opacity-100" />
                                                <span className="font-medium">Create Passkey</span>
                                            </Button>
                                            <Button
                                                variant="ghost"
                                                className="w-full justify-start h-9 px-2 text-foreground hover:text-foreground hover:bg-muted/60"
                                                onClick={() => {
                                                    handlePasskeySignIn()
                                                    setPasskeyOpen(false)
                                                }}
                                                disabled={connect.isPending}
                                            >
                                                <Fingerprint className="mr-2 h-4 w-4 opacity-50 group-hover:opacity-100" />
                                                <span className="font-medium">Sign in with Passkey</span>
                                            </Button>
                                        </div>

                                        {/* Network Section */}
                                        {/* <div className="tempo-divider-dashed -mx-4" />
                                        <div className="flex items-center justify-between">
                                            <span className="text-[12px] tempo-muted tempo-numeric">Network</span>
                                            <div className="flex items-center gap-1.5">
                                                <div className="w-1.5 h-1.5 rounded-full tempo-status-success" />
                                                <span className="text-xs font-bold text-foreground">Tempo</span>
                                            </div>
                                        </div> */}
                                    </div>
                                )}
                            </div>
                        </PopoverContent>
                    </Popover>

                    <Separator orientation="vertical" className="h-5 tempo-divider mx-1" />

                    <div className="flex items-center space-x-2 pl-1">
                        <Popover open={accountOpen} onOpenChange={setAccountOpen}>
                            <PopoverTrigger asChild>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    className="flex items-center gap-2 px-3 hover:bg-transparent rounded-md h-8 group"
                                >
                                    <Avatar className="h-5 w-5 rounded-full tempo-border">
                                        {avatarUrl ? (
                                            <AvatarImage src={avatarUrl} alt={displayName} />
                                        ) : (
                                            <AvatarFallback className="bg-background tempo-mono tempo-muted tempo-mono tempo-border">
                                                {avatarFallback}
                                            </AvatarFallback>
                                        )}
                                    </Avatar>
                                    <span className="text-sm tempo-mono font-medium truncate max-w-[120px] hidden lg:block" title={displayName}>
                                        {displayName}
                                    </span>
                                    <ChevronsUpDown className="h-3 w-3 opacity-30" />
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-56 p-0 tempo-popover shadow-none rounded-xl" align="end">
                                {/* Header Section */}
                                <div className="p-4 bg-background">
                                    <div className="flex items-center gap-3">
                                        <Avatar className="h-10 w-10 rounded-full tempo-border">
                                            {avatarUrl ? (
                                                <AvatarImage src={avatarUrl} alt={displayName} />
                                            ) : (
                                                <AvatarFallback className="bg-background tempo-mono tempo-muted text-sm font-medium tempo-border">
                                                    {avatarFallback}
                                                </AvatarFallback>
                                            )}
                                        </Avatar>
                                        <div className="flex flex-col">
                                            <span className="text-sm tempo-mono tempo-numeric font-bold truncate" title={displayName}>{displayName}</span>
                                            {user?.email && (
                                                <span className="text-[10px] tempo-mono tempo-numeric tempo-muted truncate" title={user.email}>
                                                    {user.email}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* Body Section */}
                                <div className="p-4 bg-background space-y-4 tempo-t-border rounded-t-xl">
                                    {/* Profile Section */}
                                    <div className="space-y-2 cursor-pointer group">
                                        <div className="flex items-center justify-between">
                                            <span className="text-[12px] tempo-numeric tempo-muted group-hover:tempo-blue">Profile</span>
                                            <ChevronRight className="h-3 w-3 opacity-0 group-hover:opacity-100 transition-opacity tempo-blue" />
                                        </div>
                                    </div>

                                    {/* Settings Section */}
                                    <div className="tempo-divider-dashed -mx-4" />
                                    <div className="space-y-2 cursor-pointer group">
                                        <div className="flex items-center justify-between">
                                            <span className="text-[12px] tempo-numeric tempo-muted group-hover:tempo-blue">Settings</span>
                                            <ChevronRight className="h-3 w-3 opacity-0 group-hover:opacity-100 transition-opacity tempo-blue" />
                                        </div>
                                    </div>

                                    {/* Logout Section */}
                                    <div className="tempo-divider-dashed -mx-4" />
                                    <Button
                                        variant="ghost"
                                        className="w-full justify-start h-9 px-2 text-foreground hover:text-foreground hover:bg-muted/60"
                                        onClick={() => {
                                            handleLogout()
                                            setAccountOpen(false)
                                        }}
                                    >
                                        <LogOut className="mr-2 h-4 w-4" />
                                        <span className="font-medium">Log out</span>
                                    </Button>
                                </div>
                            </PopoverContent>
                        </Popover>
                    </div>
                </div>
            </header>

            {/* 创建组织弹窗 */}
            {showCreateForm && (
                <div className="fixed inset-0 bg-background/80 backdrop-blur-sm flex items-center justify-center z-50">
                    <Card className="w-full max-w-md tempo-popover shadow-none">
                        <CardHeader className="p-4 tempo-divider">
                            <CardTitle className="text-base font-bold">Create Organization</CardTitle>
                            <CardDescription className="text-xs tempo-muted">Enter your organization details</CardDescription>
                        </CardHeader>
                        <CardContent className="p-4">
                            <form onSubmit={handleCreateSubmit} className="space-y-4">
                                <div className="space-y-1.5">
                                    <Label htmlFor="name" className="text-xs tempo-muted uppercase tempo-mono">Organization Name</Label>
                                    <Input
                                        id="name"
                                        value={formData.name}
                                        onChange={(e) => handleInputChange('name', e.target.value)}
                                        placeholder="Enter organization name"
                                        disabled={isCreating}
                                        required
                                        className="h-8 rounded-sm tempo-border bg-background text-sm"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="slug" className="text-xs tempo-muted uppercase tempo-mono">Organization Slug</Label>
                                    <Input
                                        id="slug"
                                        value={formData.slug}
                                        onChange={(e) => handleInputChange('slug', e.target.value)}
                                        placeholder="acme-labs"
                                        disabled={isCreating}
                                        required
                                        className="h-8 rounded-sm tempo-border bg-background text-sm font-mono"
                                    />
                                    <p className="text-[10px] tempo-muted leading-tight">
                                        Lowercase, numbers and hyphens only (min 3 characters)
                                    </p>
                                </div>
                                <div className="flex space-x-2 pt-2">
                                    <Button type="submit" disabled={isCreating} className="flex-1 h-8 rounded-sm bg-foreground text-background hover:bg-foreground/90 text-xs font-bold">
                                        {isCreating ? 'CREATING...' : 'CREATE'}
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        onClick={() => setShowCreateForm(false)}
                                        disabled={isCreating}
                                        className="flex-1 h-8 rounded-sm tempo-border text-xs font-bold"
                                    >
                                        CANCEL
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
