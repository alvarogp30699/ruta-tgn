const I = ({ d, size = 20, fill = 'none', sw = 2, children, ...p }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth={sw}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
    {d ? <path d={d} /> : children}
  </svg>
);

export const Bus = (p) => <I {...p}><rect x="4" y="3" width="16" height="15" rx="3" /><path d="M4 11h16M8 21v-3M16 21v-3" /><circle cx="8" cy="14.5" r=".8" fill="currentColor" /><circle cx="16" cy="14.5" r=".8" fill="currentColor" /></I>;
export const Train = (p) => <I {...p}><rect x="5" y="3" width="14" height="14" rx="3" /><path d="M5 10h14M8 21l2-4M16 21l-2-4" /><circle cx="9" cy="13.5" r=".8" fill="currentColor" /><circle cx="15" cy="13.5" r=".8" fill="currentColor" /></I>;
export const Walk = (p) => <I {...p}><circle cx="13" cy="4" r="1.6" /><path d="M10 21l2-6-2.5-2.5L11 8l3 3 3 1M9.5 12.5 8 16l-2 1" /></I>;
export const Swap = (p) => <I {...p} d="M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3" />;
export const Search = (p) => <I {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></I>;
export const Locate = (p) => <I {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></I>;
export const Pin = (p) => <I {...p}><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.5" /></I>;
export const Star = ({ on, ...p }) => <I {...p} fill={on ? 'currentColor' : 'none'} d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />;
export const Back = (p) => <I {...p} d="M15 5l-7 7 7 7" />;
export const Close = (p) => <I {...p} d="M6 6l12 12M18 6 6 18" />;
export const Clock = (p) => <I {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></I>;
export const Info = (p) => <I {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.01" /></I>;
export const Route = (p) => <I {...p}><circle cx="6" cy="19" r="2.5" /><circle cx="18" cy="5" r="2.5" /><path d="M8.5 19H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.5" /></I>;
export const Stop = (p) => <I {...p}><path d="M7 21V3M7 4h10v7H7" /><path d="M10 7.5h4" /></I>;
export const Bell = (p) => <I {...p}><path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4z" /><path d="M10 21h4" /></I>;
export const Share = (p) => <I {...p}><path d="M12 15V3M8 7l4-4 4 4" /><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" /></I>;
export const Chevron = (p) => <I {...p} d="m9 5 7 7-7 7" />;
export const Arrow = (p) => <I {...p} d="M5 12h14M13 6l6 6-6 6" />;
export const Home = (p) => <I {...p}><path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z" /></I>;
export const Briefcase = (p) => <I {...p}><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18" /></I>;

export function ModeIcon({ mode, ...p }) {
  return mode === 'rail' || mode === 'metro' || mode === 'tram' ? <Train {...p} /> : <Bus {...p} />;
}
