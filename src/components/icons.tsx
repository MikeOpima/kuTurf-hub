type Props = { className?: string };

export function Arrow({ className = "size-4" }: Props) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <path d="M2.5 8h11M9 3.5 13.5 8 9 12.5" />
    </svg>
  );
}

export function Person({ className = "size-5" }: Props) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <circle cx="10" cy="6.5" r="3" />
      <path d="M4.5 16.5c.4-3 2.6-4.5 5.5-4.500s5.1 1.5 5.5 4.500z" />
    </svg>
  );
}

/** A football panel with a pitch's halfway line and centre circle. */
export function Mark({ className = "size-8" }: Props) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={className}>
      <path d="M16 1.5 29 9v14l-13 7.500L3 23V9z" fill="#c8ff00" />
      <path d="M3 16h7m12 0h7" stroke="#0b0d0d" strokeWidth="2.5" />
      <circle cx="16" cy="16" r="6" fill="none" stroke="#0b0d0d" strokeWidth="2.5" />
      <circle cx="16" cy="16" r="1.8" fill="#0b0d0d" />
    </svg>
  );
}
