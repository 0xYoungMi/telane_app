import { create } from 'zustand';
import type { SupportedToken } from '@/lib/api/runs'
import { listSupportedTokens } from '@/lib/api/runs'

interface SupportedTokensState {
  supportedTokens: SupportedToken[];
  loading: boolean;
  loaded: boolean;
  error?: string;
  loadSupportedTokens: () => Promise<void>;
}

export const useSupportedTokens = create<SupportedTokensState>((set, get) => ({
  supportedTokens: [],
  loading: false,
  loaded: false,
  error: undefined,
  loadSupportedTokens: async () => {
    set({ loading: true, error: undefined });
    try {
      const tokens: SupportedToken[] = await listSupportedTokens();
      set({ supportedTokens: tokens, loading: false, loaded: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load supported tokens';
      set({ error: message, loading: false, loaded: true });
    }
  },
}));
