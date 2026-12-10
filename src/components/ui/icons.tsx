/** Minimal inline icons (stroke, 24px grid) so we don't ship an icon library. */
type P = { className?: string };
const base = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export const IconHome = ({ className }: P) => (<svg viewBox="0 0 24 24" className={className} {...base}><path d="M3 11 12 4l9 7" /><path d="M5 10v10h14V10" /></svg>);
export const IconCheck = ({ className }: P) => (<svg viewBox="0 0 24 24" className={className} {...base}><path d="m5 12 5 5L20 7" /></svg>);
export const IconBook = ({ className }: P) => (<svg viewBox="0 0 24 24" className={className} {...base}><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5Z" /><path d="M8 7h7" /></svg>);
export const IconMegaphone = ({ className }: P) => (<svg viewBox="0 0 24 24" className={className} {...base}><path d="M3 11v2a1 1 0 0 0 1 1h3l6 4V6L7 10H4a1 1 0 0 0-1 1Z" /><path d="M17 9a4 4 0 0 1 0 6" /></svg>);
export const IconUser = ({ className }: P) => (<svg viewBox="0 0 24 24" className={className} {...base}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>);
export const IconUsers = ({ className }: P) => (<svg viewBox="0 0 24 24" className={className} {...base}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6" /></svg>);
export const IconUpload = ({ className }: P) => (<svg viewBox="0 0 24 24" className={className} {...base}><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v4h16v-4" /></svg>);
export const IconBell = ({ className }: P) => (<svg viewBox="0 0 24 24" className={className} {...base}><path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2Z" /><path d="M10 21h4" /></svg>);
export const IconChevronLeft = ({ className }: P) => (<svg viewBox="0 0 24 24" className={className} {...base}><path d="m15 18-6-6 6-6" /></svg>);
export const IconChevronRight = ({ className }: P) => (<svg viewBox="0 0 24 24" className={className} {...base}><path d="m9 18 6-6-6-6" /></svg>);
export const IconSave = ({ className }: P) => (<svg viewBox="0 0 24 24" className={className} {...base}><path d="M5 3h11l3 3v15H5V3Z" /><path d="M8 3v5h7V3M8 21v-7h8v7" /></svg>);
export const IconLogout = ({ className }: P) => (<svg viewBox="0 0 24 24" className={className} {...base}><path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" /></svg>);
