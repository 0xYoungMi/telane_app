
"use client"

import { useRouter } from "next/navigation"
import { useCallback, useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Separator } from "@/components/ui/separator"
import { ChevronsUpDown, PlusCircle, Fingerprint, LogOut, ChevronRight, Link, Check } from "lucide-react"
import { cn } from "@/lib/utils"
import { createClient } from "@/lib/supabase/client"
import { Organization } from "@/lib/api/org"
import { useOrgStore } from "@/stores/use-org-store"
import { useBillingStore } from "@/stores/use-billing-store"
import { useAuth } from "@/components/auth/auth-provider"
import { useConnection, useConnect, useDisconnect, useConnectors } from "wagmi"
import { Actions } from "wagmi/tempo"
import { tempoConfig } from "../wallet/wagmi.tempo.config"
import { formatUnits } from "viem"
import { useSupportedTokensStore } from '@/stores/use-supported-tokens-store'
import { CreateOrgModal } from "@/components/orgs/create-org-modal"
import { JoinOrgModal } from "@/components/orgs/join-org-modal"
import { usePublicPolicy } from "@/hooks/usePublicPolicy"
import { CopyButton } from "@/components/common/copy-button"
import { FundPasskeyModal } from "@/components/layout/fund-passkey-modal"

interface HeaderProps {
    organizations?: Organization[]
}

export function Header({ organizations = [] }: HeaderProps) {
    const router = useRouter()
    usePublicPolicy()

    const { currentOrgId, setCurrentOrgId } = useOrgStore()
    const { billingSnapshot, billingLoaded } = useBillingStore()
    const { user } = useAuth()
    const { address, isConnected } = useConnection()
    const connect = useConnect()
    const disconnect = useDisconnect()
    const connectors = useConnectors()

    // Derive displayName and avatar from Supabase user metadata
    const displayName = user?.user_metadata?.name ?? user?.email ?? "User"
    const avatarUrl = user?.user_metadata?.picture ?? user?.user_metadata?.avatar_url ?? null
    const avatarFallback = displayName.slice(0, 2).toUpperCase()
    const accountDropdownWidth = useMemo(() => {
        const basis = user?.email ?? displayName
        return `${basis.length + 12}ch`
    }, [displayName, user?.email])

    const webAuthnConnector = useMemo(
        () => connectors.find((connector) => connector.id === 'webAuthn'),
        [connectors],
    )
    const handlePasskeySignIn = async () => {
        if (!webAuthnConnector || connect.isPending) return
        try {
            setPasskeyAction("sign-in")
            await connect.mutateAsync({
                connector: webAuthnConnector,
                capabilities: { selectAccount: true, type: 'sign-in' },
            })
        } catch (error) {
            console.error(error)
            setPasskeyAction(null)
        }
    }


    const handlePasskeySignUp = async () => {
        if (!webAuthnConnector || connect.isPending) return
        try {
            setPasskeyAction("sign-up")
            await connect.mutateAsync({
                connector: webAuthnConnector,
                capabilities: { type: 'sign-up' },
            })
        } catch (error) {
            console.error(error)
            setPasskeyAction(null)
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
    const [showJoinOrgForm, setShowJoinOrgForm] = useState(false)
    const [showFundPasskeyModal, setShowFundPasskeyModal] = useState(false)
    const [passkeyAction, setPasskeyAction] = useState<"sign-in" | "sign-up" | null>(null)

    const handleLogout = async () => {
        const supabase = createClient()
        await supabase.auth.signOut()
        disconnect.mutate()
    }
    useEffect(() => {
        if (connect.error) console.error(connect.error)
    }, [connect.error])

    useEffect(() => {
        if (isConnected || !connect.isPending) {
            setPasskeyAction(null)
        }
    }, [isConnected, connect.isPending])

    const handleOrgChange = useCallback((orgId: string) => {
        setCurrentOrgId(orgId)
    }, [setCurrentOrgId])


    const [orgOpen, setOrgOpen] = useState(false)
    const [passkeyOpen, setPasskeyOpen] = useState(false)
    const [accountOpen, setAccountOpen] = useState(false)
    const { supportedTokens, loading: loadingTokens, } = useSupportedTokensStore()

    // Token balances state
    const [tokenBalances, setTokenBalances] = useState<Record<string, string | null>>({})
    const [loadingBalances, setLoadingBalances] = useState<Record<string, boolean>>({})
    const currentOrg = organizations.find(org => org.id === currentOrgId)
    const roleBadge = currentOrg?.role?.toUpperCase()
    const planBadge = billingSnapshot?.plan?.toUpperCase()
    const planBadgeLabel = billingLoaded ? (planBadge ?? '—') : '…'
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
            <header className="sticky top-0 bg-background flex items-center justify-between px-[24px] min-[1240px]:px-[84px] py-[48px] min-[1240px]:pt-[48px] min-h-16 select-none relative z-[1]">
                <div className="flex items-center gap-4">
                    <button
                        type="button"
                        onClick={() => router.push('/')}
                        className="flex items-center gap-2 mr-2 cursor-pointer"
                        aria-label="Go to home"
                    >
                        <div className="h-6 w-6 rounded-none bg-foreground flex items-center justify-center">
                            <span className="text-[13px] font-extrabold text-background leading-none">T</span>
                        </div>
                        <h1 className="text-[24px] font-bold italic tracking-tight text-foreground hidden sm:block">
                            Telane
                        </h1>
                    </button>

                    <Separator orientation="vertical" className="h-5 tempo-divider" />
                    {/* Organization Identity UI */}
                    <Popover open={orgOpen} onOpenChange={setOrgOpen}>
                        <PopoverTrigger asChild>
                            <Button
                                variant="ghost"
                                size="sm"
                                role="combobox"
                                aria-expanded={orgOpen}
                                className="min-w-[200px] flex items-center justify-between gap-2 px-2 hover:bg-transparent h-8 transition-colors rounded-sm hover:tempo-border"
                            >
                                <div className="flex items-center justify-between gap-3 w-full overflow-hidden">
                                    <span className="tempo-text-action tempo-mono truncate">
                                        {currentOrg?.name || "Select Organization"}
                                    </span>
                                    <div className="flex items-center gap-2 shrink-0">
                                        {roleBadge && (
                                            <span className="px-1.5 py-0.5 rounded-sm tempo-border text-[10px] uppercase tracking-wide font-medium">
                                                {roleBadge}
                                            </span>
                                        )}
                                        <span className="px-1.5 py-0.5 rounded-sm tempo-border text-[10px] uppercase tracking-wide font-medium tempo-muted">
                                            {planBadgeLabel}
                                        </span>
                                    </div>
                                </div>
                                <ChevronsUpDown className="ml-1 h-4 w-4 shrink-0 opacity-50" />
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-[280px] p-0 tempo-popover shadow-none rounded-lg" align="start">
                            {/* Header Section */}
                            <div className="p-4 bg-background">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="flex flex-col">
                                        <span className="text-[13px] font-semibold truncate">{currentOrg?.name || "No Organization"}</span>
                                        {currentOrg?.slug && (
                                            <span className="text-[11px] tempo-mono tempo-muted truncate">{currentOrg.slug}</span>
                                        )}
                                        <div className="mt-2 flex items-center gap-2">
                                            {roleBadge && (
                                                <span className="px-1.5 py-0.5 rounded-sm tempo-border text-[10px] uppercase tracking-wide font-medium">
                                                    {roleBadge}
                                                </span>
                                            )}
                                            <span className="px-1.5 py-0.5 rounded-sm tempo-border text-[10px] uppercase tracking-wide font-medium tempo-muted">
                                                {planBadgeLabel}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Body Section */}
                            <div className="p-4 bg-background space-y-4 tempo-t-border rounded-t-lg">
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
                                                    <span className="tempo-text-action tempo-mono truncate">{org.name}</span>
                                                    <span className="text-[11px] tempo-muted truncate tempo-mono">{org.slug}</span>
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
                                        className="w-full justify-start h-9 px-2 text-foreground hover:text-foreground hover:bg-muted/30 cursor-pointer"
                                        onClick={() => {
                                            setShowCreateForm(true)
                                            setOrgOpen(false)
                                        }}
                                    >
                                        <PlusCircle className="mr-2 h-4 w-4 opacity-50 group-hover:opacity-100" />
                                        <span className="tempo-text-action">Create New Organization</span>
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        className="w-full justify-start h-9 px-2 text-foreground hover:text-foreground hover:bg-muted/30 cursor-pointer"
                                        onClick={() => {
                                            setShowJoinOrgForm(true)
                                            setOrgOpen(false)
                                        }}
                                    >
                                        <Link className="mr-2 h-4 w-4 opacity-50 group-hover:opacity-100" />
                                        <span className="tempo-text-action">Join Organization</span>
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
                                    className="h-8 px-3 flex items-center gap-2 rounded-sm hover:bg-transparent group"
                                >
                                    <Fingerprint className="h-4 w-4 text-foreground" />
                                    <span className="text-[13px] tempo-numeric font-medium">
                                        {formatAddress(address)}
                                    </span>
                                    <div className="px-1.5 py-0.5 rounded-sm tempo-border text-[10px] uppercase tracking-wide font-medium tempo-muted">
                                        Tempo
                                    </div>
                                    <ChevronsUpDown className="h-3 w-3 opacity-30 group-hover:opacity-100 transition-opacity" />
                                </Button>
                            ) : (
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-8 px-3 flex items-center gap-2 rounded-sm hover:bg-transparent"
                                >
                                    <Fingerprint className="h-4 w-4 text-muted-foreground" />
                                    <span className="tempo-text-action">
                                        {connect.isPending && passkeyAction === "sign-in"
                                            ? "Signing in..."
                                            : connect.isPending && passkeyAction === "sign-up"
                                                ? "Creating..."
                                                : "Passkey"}
                                    </span>
                                    <ChevronsUpDown className="h-3 w-3 opacity-30" />
                                </Button>
                            )}
                        </PopoverTrigger>
                        <PopoverContent className="w-72 p-0 tempo-popover shadow-none rounded-lg " align="end">
                            {/* Header Section */}
                            <div className="p-4 bg-background">
                                <div className="flex items-center gap-3">
                                    <div className="h-10 w-10 rounded-full tempo-border bg-background flex items-center justify-center">
                                        <Fingerprint className="h-6 w-6 text-foreground" />
                                    </div>
                                    <div className="flex flex-col">
                                        <span className="text-[13px] font-semibold text-foreground">Execution Identity</span>
                                        <span className="tempo-text-field-label">WebAuthn / Passkey</span>
                                    </div>
                                </div>
                            </div>

                            {/* Body Section */}
                            <div className="p-4 bg-background tempo-t-border rounded-t-lg">
                                {isConnected ? (
                                    <div className="space-y-4">
                                        {/* Address Section */}
                                        <div className="space-y-2">
                                            <div className="flex items-center justify-between">
                                                <span className="tempo-text-field-label">Address</span>
                                                <CopyButton value={address || ""} />
                                            </div>
                                            <div className="text-[13px] tempo-numeric text-foreground break-all leading-snug">
                                                {address}
                                            </div>
                                        </div>

                                        {/* Balances Section */}
                                        <div className="tempo-divider-dashed -mx-4" />
                                        <div className=" ">
                                            <div className="flex items-center mb-2">
                                                <span className="tempo-text-field-label">Balances</span>
                                            </div>
                                            <div className="space-y-1">
                                                {loadingTokens ? (
                                                    <span className="tempo-text-body">Loading…</span>
                                                ) : supportedTokens.length === 0 ? (
                                                    <span className="tempo-text-body">No supported tokens</span>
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
                                            <span className="tempo-text-field-label">Network</span>
                                            <div className="flex items-center gap-1.5">
                                                <div className="w-1.5 h-1.5 rounded-full tempo-status-success" />
                                                <span className="text-[13px] font-medium text-foreground">Tempo</span>
                                            </div>
                                        </div>
                                        <div className="tempo-divider-dashed -mx-4" />
                                        <Button
                                            variant="ghost"
                                            className="w-full justify-start h-9 px-2 text-foreground hover:text-foreground hover:bg-muted/30 cursor-pointer"
                                            onClick={() => {
                                                setPasskeyOpen(false)
                                                setShowFundPasskeyModal(true)
                                            }}
                                        >
                                            <PlusCircle className="mr-2 h-4 w-4" />
                                            Deposit
                                        </Button>
                                        <div className="tempo-divider-dashed -mx-4" />
                                        <Button
                                            variant="ghost"
                                            className="w-full justify-start h-9 px-2 text-foreground hover:text-foreground hover:bg-muted/30 cursor-pointer"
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
                                        <div className="px-1 tempo-text-body">
                                            Passkeys are used to securely sign transactions on the Tempo network.
                                        </div>

                                        {/* Actions Section */}
                                        <div className="tempo-divider-dashed -mx-4" />
                                        <div className="space-y-1">
                                            <Button
                                                variant="ghost"
                                                className="w-full justify-start h-9 px-2 text-foreground hover:text-foreground hover:bg-muted/30 cursor-pointer"
                                                onClick={() => {
                                                    handlePasskeySignUp()
                                                    setPasskeyOpen(false)
                                                }}
                                                disabled={connect.isPending}
                                            >
                                                <PlusCircle className="mr-2 h-4 w-4 opacity-50 group-hover:opacity-100" />
                                                <span className="tempo-text-action">Create Passkey</span>
                                            </Button>
                                            <Button
                                                variant="ghost"
                                                className="w-full justify-start h-9 px-2 text-foreground hover:text-foreground hover:bg-muted/30 cursor-pointer"
                                                onClick={() => {
                                                    handlePasskeySignIn()
                                                    setPasskeyOpen(false)
                                                }}
                                                disabled={connect.isPending}
                                            >
                                                <Fingerprint className="mr-2 h-4 w-4 opacity-50 group-hover:opacity-100" />
                                                <span className="tempo-text-action">Sign in with Passkey</span>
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
                                    className="flex items-center gap-2 px-3 hover:bg-transparent rounded-sm h-8 group"
                                >
                                    <Avatar className="h-5 w-5 rounded-full tempo-border">
                                        {avatarUrl ? (
                                            <AvatarImage src={avatarUrl} alt={displayName} />
                                        ) : (
                                            <AvatarFallback className="bg-background text-[10px] uppercase tracking-wide font-medium tempo-muted tempo-border">
                                                {avatarFallback}
                                            </AvatarFallback>
                                        )}
                                    </Avatar>
                                    <span
                                        className="tempo-text-action hidden lg:inline-block whitespace-nowrap"
                                        title={displayName}
                                    >
                                        {displayName}
                                    </span>
                                    <ChevronsUpDown className="h-3 w-3 opacity-30" />
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent
                                className="p-0 tempo-popover shadow-none rounded-xl"
                                align="end"
                                style={{ width: accountDropdownWidth }}
                            >
                                {/* Header Section */}
                                <div className="p-4 bg-background">
                                    <div className="flex items-center gap-3">
                                        <Avatar className="h-10 w-10 rounded-full tempo-border">
                                            {avatarUrl ? (
                                                <AvatarImage src={avatarUrl} alt={displayName} />
                                            ) : (
                                                <AvatarFallback className="bg-background text-[10px] uppercase tracking-wide font-medium tempo-muted tempo-border">
                                                    {avatarFallback}
                                                </AvatarFallback>
                                            )}
                                        </Avatar>
                                        <div className="flex flex-col">
                                            <span className="text-[13px] font-semibold truncate" title={displayName}>{displayName}</span>
                                            {user?.email && (
                                                <span className="text-[11px] tempo-mono tempo-muted truncate" title={user.email}>
                                                    {user.email}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* Body Section */}
                                <div className="p-4 bg-background space-y-4 tempo-t-border rounded-t-xl">
                                    {/* My Requests Section */}
                                    <div className="space-y-2 cursor-pointer group" onClick={() => {
                                        router.push('/join-requests')
                                        setAccountOpen(false)
                                    }}>
                                        <div className="flex items-center justify-between">
                                            <span className="tempo-text-action tempo-muted group-hover:tempo-blue">My Requests</span>
                                            <ChevronRight className="h-3 w-3 opacity-0 group-hover:opacity-100 transition-opacity tempo-blue" />
                                        </div>
                                    </div>

                                    {/* Settings Section */}
                                    <div className="tempo-divider-dashed -mx-4" />
                                    <div className="space-y-2 cursor-pointer group" onClick={() => {
                                        router.push('/settings')
                                        setAccountOpen(false)
                                    }}>
                                        <div className="flex items-center justify-between">
                                            <span className="tempo-text-action tempo-muted group-hover:tempo-blue">Settings</span>
                                            <ChevronRight className="h-3 w-3 opacity-0 group-hover:opacity-100 transition-opacity tempo-blue" />
                                        </div>
                                    </div>

                                    {/* Logout Section */}
                                    <div className="tempo-divider-dashed -mx-4" />
                                    <Button
                                        variant="ghost"
                                        className="w-full justify-start h-9 px-2 text-foreground hover:text-foreground hover:bg-muted/30 cursor-pointer"
                                        onClick={() => {
                                            handleLogout()
                                            setAccountOpen(false)
                                        }}
                                    >
                                        <LogOut className="mr-2 h-4 w-4" />
                                        <span className="tempo-text-action">Log out</span>
                                    </Button>
                                </div>
                            </PopoverContent>
                        </Popover>
                    </div>
                </div>
            </header>

            {/* Create Org Modal */}
            <CreateOrgModal
                open={showCreateForm}
                onOpenChange={setShowCreateForm}
            />
            {/* Join Org Modal */}
            <JoinOrgModal
                open={showJoinOrgForm}
                onOpenChange={setShowJoinOrgForm}
            />
            <FundPasskeyModal
                open={showFundPasskeyModal}
                onOpenChange={setShowFundPasskeyModal}
                address={address}
                supportedTokens={supportedTokens}
            />
        </>
    )
}
