import React from 'react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';

export interface ToastItem {
  id: string;
  text: string;
  kind: 'info' | 'error' | 'success';
}

interface ToastBannerProps {
  toast: ToastItem | null;
}

export const ToastBanner: React.FC<ToastBannerProps> = ({ toast }) => {
  if (!toast) return null;
  const Icon =
    toast.kind === 'error'
      ? AlertCircle
      : toast.kind === 'success'
        ? CheckCircle2
        : Info;

  return (
    <div className={`toast-banner toast-${toast.kind}`} role="status" aria-live="polite">
      <Icon size={17} />
      <span>{toast.text}</span>
    </div>
  );
};
