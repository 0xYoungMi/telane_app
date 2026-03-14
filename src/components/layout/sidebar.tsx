"use client"

import React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"

const navigation = [
    { name: "Home", href: "/" },
    { name: "Runs", href: "/runs" },
    { name: "Payees", href: "/payees" },
    { name: "Members", href: "/members" },
    { name: "Plan", href: "/plan" },
    { name: "Settings", href: "/settings" },
]

export function Sidebar() {
    const pathname = usePathname()

    return (
        <div className="w-64 h-full bg-background tempo-border rounded-xl flex flex-col overflow-hidden">
            {/* Sidebar Header Section */}
            <div className="h-10 px-4 bg-background flex items-center">
                <div className="text-[11px] uppercase tracking-wide tempo-muted">
                    Navigation
                </div>
            </div>

            {/* Sidebar Body Section */}
            <div className="flex-1 bg-background tempo-t-border rounded-t-xl">
                <nav className="p-2 space-y-1">
                    {navigation.map((item, index) => (
                        <React.Fragment key={item.name}>
                            <Link
                                href={item.href}
                                className={cn(
                                    "flex items-center pl-2 tempo-mono h-9 tempo-text-action rounded-md transition-colors",
                                    pathname === item.href
                                        ? "bg-muted/30 text-foreground"
                                        : "text-muted-foreground hover:tempo-blue hover:bg-muted/40"
                                )}
                            >
                                {item.name}
                            </Link>
                            {index < navigation.length - 1 && (
                                <div className="tempo-divider-dashed -mx-4" />
                            )}
                        </React.Fragment>
                    ))}
                </nav>
            </div>
        </div>
    )
}
