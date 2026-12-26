import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'btn-primary font-semibold',
  secondary: 'btn-secondary font-medium',
  ghost: 'bg-transparent border border-transparent text-muted hover:text-fg hover:bg-raised font-medium',
};

export function Button({
  variant = 'secondary',
  type = 'button',
  className = '',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`min-h-[44px] px-4 py-2 rounded-xl text-sm inline-flex items-center justify-center gap-2 transition duration-[var(--duration-fast)] ease-slow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${VARIANT_CLASSES[variant]} ${className}`.trim()}
      {...props}
    >
      {children}
    </button>
  );
}
