import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'

interface OrgStoreState {
    currentOrgId?: string
    setCurrentOrgId: (orgId: string) => void
    clearCurrentOrgId: () => void
}

// User-specific org store factory
export const createUserOrgStore = (userId: string) => {
    return create<OrgStoreState>()(
        persist(
            (set) => ({
                currentOrgId: undefined,
                setCurrentOrgId: (orgId: string) => set({ currentOrgId: orgId }),
                clearCurrentOrgId: () => set({ currentOrgId: undefined }),
            }),
            {
                name: `currentOrgId:${userId}`,
                storage: createJSONStorage(() => localStorage),
            }
        )
    )
}

// Global store registry for reset mechanism
const storeRegistry: Set<() => void> = new Set()

export const registerStoreForReset = (resetFn: () => void) => {
    storeRegistry.add(resetFn)
}

export const resetAllStores = () => {
    storeRegistry.forEach(resetFn => resetFn())
    // Don't clear registry - allow future stores to be registered and reset
}
