"use client"

import { useEffect, useState } from "react"
import { Check, Copy } from "lucide-react"
import { cn } from "@/lib/utils"

interface CopyButtonProps {
    value: string
    className?: string
    iconClassName?: string
    title?: string
    ariaLabel?: string
    disabled?: boolean
}

export function CopyButton({
    value,
    className,
    iconClassName,
    title = "Copy",
    ariaLabel = "Copy to clipboard",
    disabled = false,
}: CopyButtonProps) {
    const [copied, setCopied] = useState(false)

    useEffect(() => {
        if (!copied) return
        const timer = setTimeout(() => setCopied(false), 1200)
        return () => clearTimeout(timer)
    }, [copied])

    return (
        <button
            type="button"
            aria-label={ariaLabel}
            title={copied ? "Copied" : title}
            className={cn(
                "inline-flex h-4 w-4 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:text-foreground hover:bg-muted/30 cursor-pointer",
                disabled && "pointer-events-none opacity-50",
                className,
            )}
            onClick={async () => {
                if (disabled) return
                await navigator.clipboard.writeText(value || "")
                setCopied(true)
            }}
        >
            {copied ? (
                <Check className={cn("h-3 w-3 text-emerald-600", iconClassName)} />
            ) : (
                <Copy className={cn("h-3 w-3", iconClassName)} />
            )}
        </button>
    )
}
