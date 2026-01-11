import type { Metadata } from "next"
import { Inter } from "next/font/google"
import "./globals.css"

import { AuthProvider } from "@/components/auth/auth-provider"
import { AppGuard } from "@/components/auth/app-guard"

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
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
      <body className={`${inter.variable} font-sans antialiased`}>
        <AuthProvider>
          <AppGuard>
            {children}
          </AppGuard>
        </AuthProvider>
      </body>
    </html>
  )
}
