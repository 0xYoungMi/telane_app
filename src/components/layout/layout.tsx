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
        <div className="flex flex-col min-h-screen bg-background">
            <Header
                organizations={organizations || []}
            />
            <div className="w-full min-w-0 mx-auto max-w-[800px] min-[1240px]:max-w-[1400px] pb-16 px-4 max-[800px]:flex max-[800px]:flex-col max-[800px]:pb-8">
                <div className="grid grid-cols-[auto_1fr] gap-3.5 max-[800px]:flex max-[800px]:flex-col">
                    <Sidebar />
                    <main className="flex-1 bg-background tempo-border rounded-xl overflow-hidden">
                        <div className="">
                            <div className="max-w-7xl mx-auto">
                                {children}
                            </div>
                        </div>
                    </main>
                </div>
            </div>
        </div>
    )
}
