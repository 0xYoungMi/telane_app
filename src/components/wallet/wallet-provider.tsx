"use client"

import "@rainbow-me/rainbowkit/styles.css"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { WagmiProvider } from "wagmi"
import { RainbowKitProvider } from "@rainbow-me/rainbowkit"
import { tempoConfig } from "./wagmi.tempo.config"


export function WalletProvider({ children }: { children: React.ReactNode }) {

    const queryClient = new QueryClient()

    return (
        <WagmiProvider config={tempoConfig}>
            <QueryClientProvider client={queryClient}>
                <RainbowKitProvider>
                    {children}
                </RainbowKitProvider>
            </QueryClientProvider>
        </WagmiProvider>
    )
}

declare module 'wagmi' {
    interface Register {
        config: typeof tempoConfig
    }
}
