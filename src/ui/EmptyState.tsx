import type { ReactNode } from 'react';

export interface EmptyStateProps {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
}

export function EmptyState({
  title,
  description,
  action,
  icon,
  className = '',
}: EmptyStateProps) {
  return (
    <div
      className={`surface-card border-dashed rounded-2xl px-5 py-7 text-center space-y-2.5 ${className}`.trim()}
    >
      {icon && (
        <div className="mx-auto w-11 h-11 rounded-full bg-raised border border-line flex items-center justify-center text-accent">
          {icon}
        </div>
      )}
      <p className="font-display text-lg text-fg">{title}</p>
      {description && <p className="text-xs text-muted leading-relaxed max-w-xs mx-auto">{description}</p>}
      {action && <div className="pt-1 flex justify-center">{action}</div>}
    </div>
  );
}
