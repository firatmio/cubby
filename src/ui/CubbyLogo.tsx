/** Cubby'nin C'si (`web/public/logo.svg`'nin zeminsiz hâli; `web/lib/theme.ts` LOGO ile aynı). */
export function CubbyLogo({ size = 22 }: { size?: number }) {
  return (
    <svg viewBox="12 12 76 76" width={size} height={size} aria-hidden>
      <path
        d="M72 28H44A16 16 0 0 0 28 44V56A16 16 0 0 0 44 72H72"
        fill="none"
        stroke="var(--text)"
        strokeWidth={15}
        strokeLinecap="round"
      />
      <rect x="66" y="43" width="14" height="14" rx="5" fill="var(--accent)" style={{ transition: "fill var(--t-accent) ease" }} />
    </svg>
  );
}
