/**
 * The handful of glyphs the sidebar needs, inline rather than from a package: six icons do
 * not justify a dependency, and these inherit currentColor so the nav's active state works
 * without a second set.
 */
const base = {
  width: 17,
  height: 17,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.9,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

export const IconOverview = () => (
  <svg {...base} aria-hidden="true">
    <rect x="3" y="3" width="7.5" height="7.5" rx="1.8" />
    <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.8" />
    <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.8" />
    <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.8" />
  </svg>
);

export const IconServices = () => (
  <svg {...base} aria-hidden="true">
    <rect x="3" y="4" width="18" height="6" rx="2" />
    <rect x="3" y="14" width="18" height="6" rx="2" />
  </svg>
);

export const IconOnCall = () => (
  <svg {...base} aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);

export const IconPolicies = () => (
  <svg {...base} aria-hidden="true">
    <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
    <circle cx="16" cy="6" r="2" />
    <circle cx="10" cy="12" r="2" />
    <circle cx="18" cy="18" r="2" />
  </svg>
);

export const IconStaff = () => (
  <svg {...base} aria-hidden="true">
    <path d="M16 20v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20" />
    <circle cx="9.5" cy="7.5" r="3.5" />
    <path d="M21 20v-1.5a4 4 0 0 0-3-3.87" />
  </svg>
);

export const IconSignOut = () => (
  <svg {...base} width={16} height={16} aria-hidden="true">
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <path d="M16 17l5-5-5-5M21 12H9" />
  </svg>
);

export const IconWarning = () => (
  <svg width={16} height={16} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" aria-hidden="true">
    <path d="M8 1.8 1.6 12.6h12.8L8 1.8Z" />
    <path d="M8 6.2v3M8 11.2h.01" />
  </svg>
);

export const BrandMark = () => (
  <svg className="brand-mark" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M13.2 2 3.6 13.6c-.5.6-.1 1.5.7 1.5h5.3l-1.6 7.2c-.2.9 1 1.4 1.5.7l9.6-11.6c.5-.6.1-1.5-.7-1.5h-5.3l1.6-7.2c.2-.9-1-1.4-1.5-.7Z" fill="#863bff" />
  </svg>
);
