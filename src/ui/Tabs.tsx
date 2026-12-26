export interface TabItem<T extends string> {
  key: T;
  label: string;
}

export interface TabsProps<T extends string> {
  items: ReadonlyArray<TabItem<T>>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  className?: string;
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  className = '',
}: TabsProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`flex flex-wrap gap-1.5 p-1 surface-card rounded-2xl ${className}`.trim()}
    >
      {items.map((item) => {
        const active = item.key === value;
        return (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.key)}
            className={`flex-1 min-w-[68px] min-h-[44px] px-3 py-2 rounded-xl text-xs font-medium transition duration-[var(--duration-fast)] ease-slow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent cursor-pointer ${
              active
                ? 'bg-accent text-on-accent border border-accent'
                : 'bg-transparent text-muted hover:text-fg border border-transparent'
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
