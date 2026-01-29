"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

const navigation = [
    { name: "Runs", href: "/runs" },
    { name: "Payees", href: "/payees" },
    { name: "Join Requests", href: "/join-requests" },
    { name: "Settings", href: "/settings" },
]

export function Sidebar() {
    const pathname = usePathname()

    return (
        <div className="w-64 h-full bg-background border-r border-border flex flex-col">
            <nav className="flex-1 px-4 py-6 space-y-1">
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
