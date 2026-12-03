import { create } from 'zustand';

export type ToastTone = 'success' | 'error' | 'info';
export interface Toast { id: number; tone: ToastTone; message: string; action?: { label: string; onClick: () => void } }

interface ToastState {
  toasts: Toast[];
  push: (t: Omit<Toast, 'id'>, ttl?: number) => void;
  dismiss: (id: number) => void;
}

let seq = 0;

export const useToasts = create<ToastState>((set, get) => ({
  toasts: [],
  push: (t, ttl = 4000) => {
    const id = ++seq;
    set({ toasts: [...get().toasts.slice(-3), { ...t, id }] });
    window.setTimeout(() => get().dismiss(id), ttl);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}));

export const toast = {
  success: (message: string, action?: Toast['action']) => useToasts.getState().push({ tone: 'success', message, action }),
  error: (message: string) => useToasts.getState().push({ tone: 'error', message }, 6000),
  info: (message: string) => useToasts.getState().push({ tone: 'info', message }),
};
