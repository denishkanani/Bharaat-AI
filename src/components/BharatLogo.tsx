export function BharatLogo({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="2"
        y="2"
        width="28"
        height="28"
        rx="8"
        className="fill-[#2D4FE0] dark:fill-[#5B7CFA]"
      />
      <circle
        cx="16"
        cy="16"
        r="8.5"
        stroke="white"
        strokeWidth="1.6"
        strokeOpacity="0.92"
      />
      <circle cx="16" cy="16" r="2.2" className="fill-[#F59E0B]" />
      <path
        d="M16 7.5V12.5M16 19.5V24.5M7.5 16H12.5M19.5 16H24.5M10 10L13.5 13.5M18.5 18.5L22 22M22 10L18.5 13.5M13.5 18.5L10 22"
        stroke="white"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeOpacity="0.88"
      />
    </svg>
  );
}
