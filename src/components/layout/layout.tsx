"use client"

import { Sidebar } from "./sidebar"
import { Header } from "./header"
import { Organization } from "@/lib/api/org"

interface LayoutProps {
    children: React.ReactNode
    organizations?: Organization[]
    currentOrgId?: string | null
    onOrgChange?: (orgId: string) => void
}

export function Layout({ children, organizations = [], currentOrgId = null, onOrgChange = () => { } }: LayoutProps) {
    return (
        <div className="min-h-screen bg-background">
            <div className="flex">
                <Sidebar
                    organizations={organizations}
                    currentOrgId={currentOrgId}
                />
                <div className="flex-1 min-w-[1200px]">
                    <Header
                        organizations={organizations}
                        currentOrgId={currentOrgId}
                        onOrgChange={onOrgChange}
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
