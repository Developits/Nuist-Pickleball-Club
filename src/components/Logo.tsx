/** The PNG icons are resized copies of src/assets/Logo.png. */
export function LogoMark({
  className,
  decorative = false,
}: {
  className?: string;
  decorative?: boolean;
}) {
  return (
    <img
      src="/icon-192.png"
      width="192"
      height="192"
      className={`rounded-lg bg-white object-contain ${className ?? ""}`}
      alt={decorative ? "" : "NUIST Pickleball Club logo"}
    />
  );
}

export function LogoLockup() {
  return (
    <span className="flex items-center gap-2">
      <LogoMark className="size-12 shrink-0" decorative />
      <span className="max-sm:sr-only leading-tight">
        <span className="block text-xs font-bold tracking-widest text-ball">NUIST</span>
        <span className="block font-display text-base font-bold">Pickleball Club</span>
      </span>
    </span>
  );
}
