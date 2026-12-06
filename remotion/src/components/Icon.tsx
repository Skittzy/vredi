import React from 'react';

const PATHS: Record<string, React.ReactNode> = {
  camera: (<><path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.6l1.4-2h5l1.4 2h1.6A2.5 2.5 0 0 1 20 8.5v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5z" /><circle cx="12" cy="12.5" r="3.4" /></>),
  tag: (<><path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1.4 1.4 0 0 1 0 2l-6.2 6.2a1.4 1.4 0 0 1-2 0z" /><circle cx="8" cy="8" r="1.5" /></>),
  heart: <path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.8C19.5 15.4 12 20 12 20z" />,
  recycle: (<><path d="M7.5 9.5 10 5.2a2 2 0 0 1 3.4 0l1.4 2.4" /><path d="M16.8 10.5l2.3 4a2 2 0 0 1-1.7 3H14.5" /><path d="M10 17.5H6.6a2 2 0 0 1-1.7-3l1.4-2.4" /><path d="M13.5 5.5l1.5 2.3 2.6-.6" /><path d="M16 15.5l-1.6 2 1.6 2.1" /><path d="M4.8 10.8l2.7-1.3.9 2.7" /></>),
  leaf: (<><path d="M5 19c0-8 5-13 14-14 0 9-5 14-13 14z" /><path d="M5 19 13 11" /></>),
  check: <path d="M5 12.5l4.2 4.2L19 7" />,
  pin: (<><path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></>),
  arrow: (<><path d="M5 12h14" /><path d="M13 6l6 6-6 6" /></>),
  search: (<><circle cx="11" cy="11" r="6" /><path d="M20 20l-4.5-4.5" /></>),
  home: (<><path d="M4 11l8-6.5 8 6.5" /><path d="M6 9.5V20h12V9.5" /></>),
  list: (<><path d="M8 7h12M8 12h12M8 17h12" /><circle cx="4.5" cy="7" r=".6" /><circle cx="4.5" cy="12" r=".6" /><circle cx="4.5" cy="17" r=".6" /></>),
  bin: (<><path d="M4.5 7h15" /><path d="M9.5 7V4.5h5V7" /><path d="M6.5 7l1 13h9l1-13" /></>),
  watch: (<><rect x="7" y="7" width="10" height="10" rx="3" /><path d="M9 7l.8-4h4.4l.8 4M9 17l.8 4h4.4l.8-4" /><path d="M12 9.8V12l1.6 1" /></>),
  chair: (<><path d="M7 3.5h10v8H7z" /><path d="M5.5 11.5h13v3h-13z" /><path d="M7 14.5V21M17 14.5V21" /></>),
  coffee: (<><rect x="5" y="3" width="14" height="18" rx="2.5" /><circle cx="12" cy="8" r="2" /><path d="M9 14h6v3.5H9z" /></>),
  photo: (<><rect x="3.5" y="5" width="17" height="14" rx="2.5" /><circle cx="9" cy="10" r="1.6" /><path d="M20.5 16l-5-5-8 8" /></>),
  sparkle: <path d="M12 3c.6 4.6 2.4 6.4 7 7-4.6.6-6.4 2.4-7 7-.6-4.6-2.4-6.4-7-7 4.6-.6 6.4-2.4 7-7z" />,
  phone: (<><rect x="7" y="3" width="10" height="18" rx="2.5" /><path d="M11 18h2" /></>),
  bolt: <path d="M13 3 5.5 13.5H12L11 21l7.5-10.5H12z" />,
};

export type IconName = keyof typeof PATHS;

export const Icon: React.FC<{ name: IconName; size?: number; color?: string; stroke?: number; fill?: string }> = ({
  name, size = 24, color = 'currentColor', stroke = 1.8, fill = 'none',
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke={color} strokeWidth={stroke}
    strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block', flexShrink: 0 }}>
    {PATHS[name]}
  </svg>
);
