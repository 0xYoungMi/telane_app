import { create } from "zustand"

export type ToastTone = "error" | "success" | "warning" | "info"

export interface ToastItem {
    id: string
    title: string
    description?: string
    tone?: ToastTone
    durationMs?: number
}

interface ToastStoreState {
    toasts: ToastItem[]
    pushToast: (toast: Omit<ToastItem, "id">) => string
    removeToast: (id: string) => void
    clearToasts: () => void
}

export const useToastStore = create<ToastStoreState>((set) => ({
    toasts: [],
    pushToast: (toast) => {
        const id = crypto.randomUUID()
        set((state) => ({
            toasts: [
                ...state.toasts,
                {
                    ...toast,
                    id,
                    durationMs: toast.durationMs ?? 4000,
                },
            ],
        }))
        return id
    },
    removeToast: (id) => set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
    clearToasts: () => set({ toasts: [] }),
}))
