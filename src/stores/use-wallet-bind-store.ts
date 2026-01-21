import { create } from "zustand"

interface WalletBindState {
    isBindModalOpen: boolean
    targetOrgId: string | null
    openBindModal: (orgId: string) => void
    closeBindModal: () => void
}

export const useWalletBindStore = create<WalletBindState>((set) => ({
    isBindModalOpen: false,
    targetOrgId: null,
    openBindModal: (orgId) => set({ isBindModalOpen: true, targetOrgId: orgId }),
    closeBindModal: () => set({ isBindModalOpen: false, targetOrgId: null }),
}))
