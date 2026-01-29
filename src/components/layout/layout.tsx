"use client"

import { Sidebar } from "./sidebar"
import { Header } from "./header"
import { useOrgStore } from "@/stores/use-org-store"

interface LayoutProps {
    children: React.ReactNode
}

export function Layout({ children }: LayoutProps) {
    const { organizations } = useOrgStore()

    return (
        <div className="flex flex-col h-screen bg-background">
            <Header
                organizations={organizations || []}
            />
            <div className="flex flex-1 overflow-hidden">
                <Sidebar />
                <main className="flex-1 overflow-y-auto bg-muted/20">
                    <div className="p-6">
                        <div className="max-w-7xl mx-auto">
                            {children}
                        </div>
                    </div>
                </main>
            </div>
        </div>
    )
}
