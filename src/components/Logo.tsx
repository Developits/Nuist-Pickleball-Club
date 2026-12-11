export function LogoMark({
  className,
  decorative = false,
}: {
  className?: string;
  decorative?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      role={decorative ? undefined : "img"}
      aria-hidden={decorative ? true : undefined}
      aria-label={decorative ? undefined : "NUIST Pickleball Club logo"}
    >
      <line
        x1="38"
        y1="38"
        x2="53"
        y2="53"
        stroke="currentColor"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <circle
        cx="26"
        cy="26"
        r="16"
        fill="none"
        stroke="currentColor"
        strokeWidth="5"
      />
      <circle cx="46" cy="17" r="10" fill="#C8F169" stroke="#06231B" strokeWidth="2.5" />
      <circle cx="42" cy="14" r="1.7" fill="#06231B" />
      <circle cx="50" cy="14" r="1.7" fill="#06231B" />
      <circle cx="46" cy="20" r="1.7" fill="#06231B" />
    </svg>
  );
}

export function LogoLockup() {
  return (
    <span className="flex items-center gap-2">
      <LogoMark className="h-9 w-9 shrink-0" decorative />
      <span className="leading-none">
        <span className="block text-[10px] font-bold tracking-[0.22em] text-ball">
          NUIST
        </span>
        <span className="block font-display text-base font-bold">
          Pickleball Club
        </span>
      </span>
    </span>
  );
}
