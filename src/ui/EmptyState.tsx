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
      className={`surface-card rounded-2xl p-6 text-center space-y-2.5 ${className}`.trim()}
    >
      {icon && <div className="flex justify-center text-muted">{icon}</div>}
      <p className="font-display text-lg text-fg">{title}</p>
      {description && <p className="text-xs text-muted leading-relaxed">{description}</p>}
      {action && <div className="pt-1 flex justify-center">{action}</div>}
    </div>
  );
}
