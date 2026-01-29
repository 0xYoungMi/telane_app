import type { Metadata } from "next" 
import "./globals.css"
import "./tempo.css"

import { AuthProvider } from "@/components/auth/auth-provider"
import { AppGuard } from "@/components/auth/app-guard"
import { WalletProvider } from "@/components/wallet/wallet-provider"
import { BindWalletModal } from "@/components/wallet/bind-wallet-modal"


export const metadata: Metadata = {
  title: "Payrun",
  description: "Payrun Web App",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en">
      <body className={`font-sans antialiased bg-background text-foreground`}>
        <AuthProvider>
          <WalletProvider>
            <AppGuard>
              {children}
              <BindWalletModal />
            </AppGuard>
          </WalletProvider>
        </AuthProvider>
      </body>
    </html>
  )
}
