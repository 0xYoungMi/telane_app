import type { Metadata } from "next"
import { Inter, JetBrains_Mono } from "next/font/google"
import "./globals.css"

import { AuthProvider } from "@/components/auth/auth-provider"
import { AppGuard } from "@/components/auth/app-guard"
import { WalletProvider } from "@/components/wallet/wallet-provider"
import { BindWalletModal } from "@/components/wallet/bind-wallet-modal"


export const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
})

export const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
})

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
      <body className={`${inter.variable}  ${jetbrainsMono.variable} font-sans antialiased bg-background text-foreground`}>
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
