import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { JoinRequestResponse } from '@/lib/api/org'

interface RequestStoreState {
    requests: JoinRequestResponse[]
    requestsLoaded: boolean
    setRequests: (requests: JoinRequestResponse[]) => void
    clearRequests: () => void
    setRequestsLoaded: (loaded: boolean) => void
}

export const createUserRequestStore = (userId: string) => {
    return create<RequestStoreState>()(
        persist(
            (set) => ({
                requests: [],
                requestsLoaded: false,
                setRequests: (requests: JoinRequestResponse[]) => set({ requests }),
                clearRequests: () => set({ requests: [], requestsLoaded: false }),
                setRequestsLoaded: (loaded: boolean) => set({ requestsLoaded: loaded }),
            }),
            {
                name: `myJoinRequests:${userId}`,
                storage: createJSONStorage(() => localStorage),
            },
        ),
    )
}
