import type { ReactNode, Ref } from 'react';

const SHAPES = {
  search: <><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></>,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  share: <path d="M12 15V3M7 8l5-5 5 5M5 13v7h14v-7" />,
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth={3} />,
  pause: <path d="M9 6v12M15 6v12" />,
  play: <path d="M8 5l11 7-11 7z" />,
  full: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  discover: <><rect x="4" y="4" width="6" height="16" rx="2" /><rect x="14" y="4" width="6" height="16" rx="2" /></>,
  build: <path d="M12 5v14M5 12h14" />,
  admin: <path d="M5 13l4 4L19 7" />,
  settings: <><path d="M4 8h9M19 8h1M4 16h1M11 16h9" /><circle cx="16" cy="8" r="2.5" /><circle cx="8" cy="16" r="2.5" /></>,
  edit: <path d="M4 20l1-4L16.5 4.5l3 3L8 19z" />,
  back: <path d="M15 5l-7 7 7 7" />,
  next: <path d="M9 5l7 7-7 7" />,
  up: <path d="M12 19V5M6 11l6-6 6 6" />,
  down: <path d="M12 5v14M6 13l6 6 6-6" />,
  person: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-5 4-7 8-7s8 2 8 7" /></>,
} satisfies Record<string, ReactNode>;
export type IconName = keyof typeof SHAPES;

export const Icon = ({ name, size = 20 }: { name: IconName; size?: number }) => (
  <svg className="icon" aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">{SHAPES[name]}</svg>
);

/** A round button that shows only an icon; [label] is its name for screen readers and the pointer. */
export const IconButton = ({ icon, label, onClick, className = '', ref, disabled }: { icon: IconName; label: string; onClick: () => void; className?: string; ref?: Ref<HTMLButtonElement>; disabled?: boolean }) => (
  <button ref={ref} type="button" className={'icon-button ' + className} aria-label={label} title={label} disabled={disabled} onClick={onClick}><Icon name={icon} /></button>
);
