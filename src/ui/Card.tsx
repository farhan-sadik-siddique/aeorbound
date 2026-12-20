import type { HTMLAttributes, ReactNode } from 'react';

export interface CardProps extends HTMLAttributes<HTMLElement> {
  children: ReactNode;
  as?: 'section' | 'div' | 'article';
}

export function Card({ children, as = 'section', className = '', ...props }: CardProps) {
  const Tag = as;
  return (
    <Tag className={`surface-card rounded-2xl p-4 ${className}`.trim()} {...props}>
      {children}
    </Tag>
  );
}
