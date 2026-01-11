"use client"

import { useCallback } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { createClient } from "@/lib/supabase/client"
import { Organization } from "@/lib/api/org"
import { useOrgStore } from "@/stores/use-org-store"
import { resetAllZustandStores } from "@/stores/reset-stores"

interface HeaderProps {
    organizations: Organization[]
}

export function Header({ organizations }: HeaderProps) {
    const router = useRouter()
    const { currentOrgId, setCurrentOrgId } = useOrgStore()

    const handleLogout = async () => {
        const supabase = createClient()
        await supabase.auth.signOut()
        resetAllZustandStores()
        router.replace('/login')
    }

    const handleOrgChange = useCallback((orgId: string) => {
        setCurrentOrgId(orgId)
    }, [setCurrentOrgId])

    const currentOrg = organizations.find(org => org.id === currentOrgId)

    return (
        <header className="h-16 bg-background border-b border-border flex items-center justify-between px-6">
            <div className="flex items-center">
                <h1 className="text-lg font-medium text-foreground">Payrun</h1>
                {organizations.length > 0 && (
                    <div className="ml-4 flex items-center">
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
                            </SelectContent>
                        </Select>
                        {currentOrg && (
                            <div className="ml-3 text-sm text-muted-foreground">
                                {currentOrg.slug}
                            </div>
                        )}
                    </div>
                )}
                {organizations.length === 0 && (
                    <span className="ml-2 text-sm text-muted-foreground">No Organization</span>
                )}
            </div>
            <div className="flex items-center space-x-4">
                <Button variant="outline" size="sm" onClick={handleLogout}>
                    Logout
                </Button>
                <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
                    <span className="text-sm font-medium text-primary">U</span>
                </div>
            </div>
        </header>
    )
}
