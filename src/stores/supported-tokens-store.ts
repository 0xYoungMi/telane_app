import { create } from 'zustand';
import type { SupportedToken } from '@/lib/api/runs'
import { listSupportedTokens } from '@/lib/api/runs'

interface SupportedTokensState {
  supportedTokens: SupportedToken[];
  loading: boolean;
  loaded: boolean;
  error?: string;
  activeOrgId?: string | null;
  loadSupportedTokens: (orgId?: string | null) => Promise<void>;
}

export const useSupportedTokens = create<SupportedTokensState>((set, get) => ({
  supportedTokens: [],
  loading: false,
  loaded: false,
  error: undefined,
  activeOrgId: null,
  loadSupportedTokens: async (orgId?: string | null) => {
    if (!orgId) {
      set({ supportedTokens: [], loading: false, loaded: true, error: undefined, activeOrgId: null })
      return
    }
    set({ loading: true, error: undefined });
    try {
      const tokens: SupportedToken[] = await listSupportedTokens(orgId);
      set({ supportedTokens: tokens, loading: false, loaded: true, activeOrgId: orgId });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load supported tokens';
      set({ error: message, loading: false, loaded: true, activeOrgId: orgId });
    }
  },
}));
