import { create } from 'zustand';
import { api, session } from '@/lib/api';
import type { User } from '@/types/api';

interface AuthState {
  user: User | null;
  ready: boolean;
  init: () => Promise<void>;
  login: (email: string, password: string) => Promise<User>;
  register: (data: Record<string, unknown>) => Promise<User>;
  logout: () => Promise<void>;
  setUser: (u: User) => void;
  can: (permission: string) => boolean;
}

export const useAuth = create<AuthState>((set, get) => ({
  user: null,
  ready: false,
  init: async () => {
    if (!session.token()) return set({ ready: true });
    try {
      set({ user: await api.get<User>('/auth/me'), ready: true });
    } catch {
      session.setToken(null);
      set({ user: null, ready: true });
    }
  },
  login: async (email, password) => {
    const { token, user } = await api.post<{ token: string; user: User }>('/auth/login', { email, password, device: 'web' });
    session.setToken(token);
    set({ user });
    return user;
  },
  register: async (data) => {
    const { token, user } = await api.post<{ token: string; user: User }>('/auth/register', data);
    session.setToken(token);
    set({ user });
    return user;
  },
  logout: async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      session.setToken(null);
      set({ user: null });
    }
  },
  setUser: (user) => set({ user }),
  // UI convenience only — the API enforces every permission server-side.
  can: (permission) => get().user?.permissions.includes(permission) ?? false,
}));

window.addEventListener('stack:unauthenticated', () => useAuth.setState({ user: null }));
