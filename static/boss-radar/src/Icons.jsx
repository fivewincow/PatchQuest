import React from 'react';

const svgProps = {
  width: 14,
  height: 14,
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};

export function RefreshIcon() {
  return (
    <svg {...svgProps}>
      <path d="M13.5 8a5.5 5.5 0 1 1-1.4-3.7" />
      <path d="M13.5 2.5v2.8h-2.8" />
    </svg>
  );
}

export function DocumentIcon() {
  return (
    <svg {...svgProps}>
      <path d="M4 2.5h5.5l3 3v8a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1z" />
      <path d="M9.5 2.5v3h3" />
      <path d="M5.5 8.5h5M5.5 11h3.5" />
    </svg>
  );
}

export function CopyIcon() {
  return (
    <svg {...svgProps}>
      <rect x="5.5" y="5.5" width="8" height="8" rx="1.2" />
      <path d="M10.5 5.5V3.7a1.2 1.2 0 0 0-1.2-1.2H3.7a1.2 1.2 0 0 0-1.2 1.2v5.6a1.2 1.2 0 0 0 1.2 1.2h1.8" />
    </svg>
  );
}

export function CheckIcon() {
  return (
    <svg {...svgProps}>
      <path d="M3.5 8.5l3 3 6-6.5" />
    </svg>
  );
}

export function SlidersIcon() {
  return (
    <svg {...svgProps}>
      <path d="M2.5 4.5h11M2.5 11.5h11" />
      <circle cx="6" cy="4.5" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="10.5" cy="11.5" r="1.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function ResetIcon() {
  return (
    <svg {...svgProps}>
      <path d="M2.5 7.5a5.5 5.5 0 1 0 1.6-3.9L2.5 5.2" />
      <path d="M2.5 2.2v3h3" />
    </svg>
  );
}

export function ShieldIcon() {
  return (
    <svg {...svgProps}>
      <path d="M8 2L3 4v4.2c0 3.1 2.1 5.8 5 6.8 2.9-1 5-3.7 5-6.8V4L8 2z" />
    </svg>
  );
}

export function ChevronDownIcon() {
  return (
    <svg {...svgProps}>
      <path d="M4 6l4 4 4-4" />
    </svg>
  );
}

export function ChevronRightIcon() {
  return (
    <svg {...svgProps}>
      <path d="M6 4l4 4-4 4" />
    </svg>
  );
}

export function PlusIcon() {
  return (
    <svg {...svgProps}>
      <path d="M8 3.5v9M3.5 8h9" />
    </svg>
  );
}

export function PlayIcon() {
  return (
    <svg {...svgProps}>
      <polygon points="5,3.5 12.5,8 5,12.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function ClockIcon() {
  return (
    <svg {...svgProps}>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M8 5v3.2l2.2 1.3" />
    </svg>
  );
}

export function ExternalIcon() {
  return (
    <svg {...svgProps}>
      <path d="M9.5 2.5h4v4" />
      <path d="M13.5 2.5L7.5 8.5" />
      <path d="M12.5 9.5v3.2a1 1 0 0 1-1 1H3.3a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1h3.2" />
    </svg>
  );
}

export function CloseIcon() {
  return (
    <svg {...svgProps}>
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  );
}

export function SpinnerIcon() {
  return (
    <svg {...svgProps} className="pq-spin">
      <circle cx="8" cy="8" r="5.5" strokeOpacity="0.25" />
      <path d="M13.5 8a5.5 5.5 0 0 1-5.5 5.5A5.5 5.5 0 0 1 2.5 8 5.5 5.5 0 0 1 8 2.5" />
    </svg>
  );
}

export function SearchIcon() {
  return (
    <svg {...svgProps}>
      <circle cx="7" cy="7" r="4.5" />
      <path d="M10.5 10.5L13.8 13.8" />
    </svg>
  );
}

export function AwardIcon() {
  return (
    <svg {...svgProps}>
      <circle cx="8" cy="6.2" r="3.7" />
      <path d="M5.7 9.4L4.8 14l3.2-1.6L11.2 14l-.9-4.6" />
    </svg>
  );
}

export function PixelRank1Icon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="2" y="4" width="2" height="2" fill="#d97706" />
      <rect x="7" y="2" width="2" height="3" fill="#f59e0b" />
      <rect x="12" y="4" width="2" height="2" fill="#d97706" />
      <rect x="2" y="6" width="12" height="5" fill="#fbbf24" />
      <rect x="4" y="6" width="2" height="2" fill="#fef3c7" />
      <rect x="10" y="6" width="2" height="2" fill="#fef3c7" />
      <rect x="7" y="7" width="2" height="2" fill="#de350b" />
      <rect x="2" y="11" width="12" height="2" fill="#b45309" />
    </svg>
  );
}

export function PixelRank2Icon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="5" y="1" width="2" height="3" fill="#0052cc" />
      <rect x="9" y="1" width="2" height="3" fill="#4c9aff" />
      <rect x="4" y="4" width="8" height="2" fill="#94a3b8" />
      <rect x="3" y="6" width="10" height="5" fill="#cbd5e1" />
      <rect x="5" y="7" width="6" height="3" fill="#f8fafc" />
      <rect x="7" y="8" width="2" height="2" fill="#0052cc" />
      <rect x="4" y="11" width="8" height="2" fill="#64748b" />
      <rect x="6" y="13" width="4" height="1" fill="#475569" />
    </svg>
  );
}

export function PixelRank3Icon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="3" y="2" width="10" height="2" fill="#b45309" />
      <rect x="3" y="4" width="10" height="5" fill="#d97706" />
      <rect x="5" y="5" width="6" height="3" fill="#fdba74" />
      <rect x="4" y="9" width="8" height="2" fill="#b45309" />
      <rect x="5" y="11" width="6" height="2" fill="#92400e" />
      <rect x="7" y="13" width="2" height="1" fill="#78350f" />
    </svg>
  );
}
