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
        <div className="flex flex-col h-screen bg-muted/20">
            <Header
                organizations={organizations || []}
            />
            <div className="w-full min-w-0 mx-auto max-w-[800px] min-[1240px]:max-w-[1400px] pt-20 pb-16 px-4 max-[800px]:flex max-[800px]:flex-col max-[800px]:pt-10 max-[800px]:pb-8">
                <div className="grid grid-cols-[auto_1fr] gap-3.5 max-[800px]:flex max-[800px]:flex-col">
                    <Sidebar />
                    <main className="flex-1 overflow-hidden bg-background tempo-border rounded-xl">
                        <div className="h-full overflow-y-auto">
                            <div className="p-6">
                                <div className="max-w-7xl mx-auto">
                                    {children}
                                </div>
                            </div>
                        </div>
                    </main>
                </div>
            </div>
        </div>
    )
}
