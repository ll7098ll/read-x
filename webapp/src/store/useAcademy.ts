import { create } from 'zustand';
import { loadMembership, type Membership } from '../services/academy';
import { auth } from '../services/firebase';

interface AcademyState {
  /** 'loading' until the signed-in account's membership has been read once. */
  status: 'loading' | 'ready' | 'error';
  membership: Membership | null;
  refresh: () => Promise<void>;
  clear: () => void;
}

export const useAcademy = create<AcademyState>()(set => ({
  status: 'loading', membership: null,
  refresh: async () => {
    const uid = auth.currentUser?.uid;
    try {
      const membership = await loadMembership();
      // An account switch during the read must not publish the previous account's academy.
      if (auth.currentUser?.uid === uid) set({ membership, status: 'ready' });
    } catch {
      if (auth.currentUser?.uid === uid) set({ membership: null, status: 'error' });
    }
  },
  clear: () => set({ membership: null, status: 'loading' }),
}));
