interface AeorboundEmblemProps {
  className?: string;
}

export function AeorboundEmblem({ className = 'w-7 h-7' }: AeorboundEmblemProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      role="img"
      aria-label="Aeorbound"
      className={className}
    >
      <g fill="none" strokeLinecap="round">
        <path
          d="M 299.5 316.4 A 108 108 0 1 1 299.5 195.6"
          stroke="var(--fg)"
          strokeWidth="38"
        />
        <path
          d="M 317.0 362.9 A 108 108 0 0 1 212.5 316.4"
          stroke="var(--page)"
          strokeWidth="58"
        />
        <path
          d="M 212.5 195.6 A 108 108 0 1 1 212.5 316.4"
          stroke="var(--accent)"
          strokeWidth="38"
        />
        <path
          d="M 195.0 149.1 A 108 108 0 0 1 299.5 195.6"
          stroke="var(--page)"
          strokeWidth="58"
        />
        <path
          d="M 195.0 149.1 A 108 108 0 0 1 299.5 195.6"
          stroke="var(--fg)"
          strokeWidth="38"
        />
      </g>
    </svg>
  );
}
