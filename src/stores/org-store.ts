import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { Organization } from '@/lib/api/org'

interface OrgStoreState {
    currentOrgId?: string
    organizations: Organization[]
    organizationsLoaded: boolean
    setCurrentOrgId: (orgId: string) => void
    clearCurrentOrgId: () => void
    setOrganizations: (organizations: Organization[]) => void
    clearOrganizations: () => void
    setOrganizationsLoaded: (loaded: boolean) => void
}

// User-specific org store factory
export const createUserOrgStore = (userId: string) => {
    return create<OrgStoreState>()(
        persist(
            (set) => ({
                currentOrgId: undefined,
                organizations: [],
                organizationsLoaded: false,
                setCurrentOrgId: (orgId: string) => set({ currentOrgId: orgId }),
                clearCurrentOrgId: () => set({ currentOrgId: undefined }),
                setOrganizations: (organizations: Organization[]) => set({ organizations }),
                clearOrganizations: () => set({ organizations: [], organizationsLoaded: false }),
                setOrganizationsLoaded: (loaded: boolean) => set({ organizationsLoaded: loaded }),
            }),
            {
                name: `currentOrgId:${userId}`,
                storage: createJSONStorage(() => localStorage),
                partialize: (state) => ({ currentOrgId: state.currentOrgId }),
            }
        )
    )
}
