"use client"

import { useEffect } from "react"
import { X } from "lucide-react"
import { useToastStore } from "@/stores/toast-store"

function toneClass(tone?: "error" | "success" | "warning" | "info"): string {
    if (tone === "error") return "tempo-toast-error"
    if (tone === "success") return "tempo-toast-success"
    if (tone === "warning") return "tempo-toast-warning"
    return "tempo-muted"
}

export function ToastViewport() {
    const toasts = useToastStore((state) => state.toasts)
    const removeToast = useToastStore((state) => state.removeToast)

    useEffect(() => {
        const timers = toasts.map((toast) => {
            const duration = toast.durationMs ?? 4000
            const timer = window.setTimeout(() => removeToast(toast.id), duration)
            return timer
        })

        return () => {
            for (const timer of timers) {
                window.clearTimeout(timer)
            }
        }
    }, [toasts, removeToast])

    if (toasts.length === 0) return null

    return (
        <div className="fixed right-4 top-4 z-[90] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2 pointer-events-none">
            {toasts.map((toast) => (
                <div key={toast.id} className="tempo-toast pointer-events-auto px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                            <div className={`tempo-toast-title ${toneClass(toast.tone)}`}>{toast.title}</div>
                            {toast.description ? <div className="tempo-toast-body mt-1">{toast.description}</div> : null}
                        </div>
                        <button
                            type="button"
                            aria-label="Dismiss notification"
                            className="h-6 w-6 inline-flex items-center justify-center rounded-sm hover:bg-muted/30 tempo-muted cursor-pointer"
                            onClick={() => removeToast(toast.id)}
                        >
                            <X className="h-3.5 w-3.5" />
                        </button>
                    </div>
                </div>
            ))}
        </div>
    )
}
