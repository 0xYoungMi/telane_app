"use client"

import { Sidebar } from "./sidebar"
import { Header } from "./header"
import { useOrgStore } from "@/stores/use-org-store"

interface LayoutProps {
    children: React.ReactNode
}

export function Layout({ children }: LayoutProps) {
    const { currentOrgId, organizations } = useOrgStore()

    return (
        <div className="min-h-screen bg-background">
            <div className="flex">
                <Sidebar
                    organizations={organizations || []}
                    currentOrgId={currentOrgId}
                />
                <div className="flex-1 min-w-[1200px]">
                    <Header
                        organizations={organizations || []}
                    />
                    <main className="p-6">
                        <div className="max-w-7xl mx-auto">
                            {children}
                        </div>
                    </main>
                </div>
            </div>
        </div>
    )
}
