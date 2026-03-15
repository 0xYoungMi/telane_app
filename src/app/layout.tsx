import type { Metadata } from "next"
import "./globals.css"
import "./tempo.css"
import { GeistMono } from "geist/font/mono"
import { GeistSans } from "geist/font/sans"

import { AuthProvider } from "@/components/auth/auth-provider"
import { AppGuard } from "@/components/auth/app-guard"
import { WalletProvider } from "@/components/wallet/wallet-provider"
import { ToastViewport } from "@/components/common/toast-viewport"

export const metadata: Metadata = {
  title: "Telane",
  description: "Telane Web App",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {

  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className={`font-sans antialiased bg-background text-foreground`}>
        <AuthProvider>
          <WalletProvider>
            <AppGuard>
              {children}
            </AppGuard>
            <ToastViewport />
          </WalletProvider>
        </AuthProvider>
      </body>
    </html>
  )
}
