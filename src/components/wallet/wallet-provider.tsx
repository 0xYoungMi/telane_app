"use client"

import "@rainbow-me/rainbowkit/styles.css"
import { useMemo } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { getDefaultConfig, RainbowKitProvider } from "@rainbow-me/rainbowkit"
import { WagmiProvider, http } from "wagmi"
import { avalanche, base, mainnet } from "wagmi/chains"

const walletConnectProjectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID || ""

const wagmiConfig = getDefaultConfig({
    appName: "Payrun",
    projectId: walletConnectProjectId,
    chains: [mainnet, base, avalanche],
    transports: {
        [mainnet.id]: http(),
        [base.id]: http(),
        [avalanche.id]: http(),
    },
})

export function WalletProvider({ children }: { children: React.ReactNode }) {
    const queryClient = useMemo(() => new QueryClient(), [])

    return (
        <WagmiProvider config={wagmiConfig}>
            <QueryClientProvider client={queryClient}>
                <RainbowKitProvider>
                    {children}
                </RainbowKitProvider>
            </QueryClientProvider>
        </WagmiProvider>
    )
}
