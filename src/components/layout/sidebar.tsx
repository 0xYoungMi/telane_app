"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Organization } from "@/lib/api/org"

const navigation = [
    { name: "Runs", href: "/runs" },
    { name: "Payees", href: "/payees" },
    { name: "Join Requests", href: "/join-requests" },
    { name: "Settings", href: "/settings" },
]

interface SidebarProps {
    organizations?: Organization[]
    currentOrgId?: string | null | undefined
}

export function Sidebar({ organizations = [], currentOrgId = null }: SidebarProps) {
    const pathname = usePathname()

    const currentOrg = organizations.find(org => org.id === currentOrgId)

    return (
        <div className="w-64 min-h-screen bg-background border-r border-border">
            <div className="p-6">
                <h1 className="text-xl font-semibold text-foreground">Payrun</h1>
                <p className="text-sm text-muted-foreground mt-1">
                    {currentOrg ? currentOrg.name : "No Organization"}
                </p>
                {currentOrg && (
                    <p className="text-xs text-muted-foreground mt-1">
                        {currentOrg.slug}
                    </p>
                )}
            </div>
            <nav className="px-4">
                {navigation.map((item) => (
                    <Link
                        key={item.name}
                        href={item.href}
                        className={`block px-3 py-2 text-sm font-medium rounded-md transition-colors ${pathname === item.href
                            ? "bg-primary text-primary-foreground"
                            : "text-muted-foreground hover:text-foreground hover:bg-accent"
                            }`}
                    >
                        {item.name}
                    </Link>
                ))}
            </nav>
        </div>
    )
}
