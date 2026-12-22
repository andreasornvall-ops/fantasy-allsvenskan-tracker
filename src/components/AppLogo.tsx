interface Props {
  className?: string;
}

export function AppLogo({ className = 'h-10 w-10' }: Props) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="fa-shield-bg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1b3f82" />
          <stop offset="100%" stopColor="#091834" />
        </linearGradient>
        <linearGradient id="fa-gold" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fde047" />
          <stop offset="55%" stopColor="#facc15" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>
      </defs>

      {/* Shield body */}
      <path
        d="M32 4 L54 11.5 L54 31 C54 45.5 44 55 32 60 C20 55 10 45.5 10 31 L10 11.5 Z"
        fill="url(#fa-shield-bg)"
        stroke="url(#fa-gold)"
        strokeWidth="3"
        strokeLinejoin="round"
      />

      {/* Top Swedish star & flanking dots */}
      <polygon
        points="32,11 33.6,15.4 38.2,15.4 34.5,18.2 35.9,22.5 32,19.8 28.1,22.5 29.5,18.2 25.8,15.4 30.4,15.4"
        fill="url(#fa-gold)"
      />
      <circle cx="21.5" cy="18" r="1.5" fill="#fde047" fillOpacity="0.9" />
      <circle cx="42.5" cy="18" r="1.5" fill="#fde047" fillOpacity="0.9" />

      {/* FA Monogram */}
      <text
        x="32"
        y="40"
        textAnchor="middle"
        fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
        fontWeight="900"
        fontSize="19"
        letterSpacing="-0.8"
        fill="#ffffff"
      >
        FA
      </text>

      {/* Golden upward trend accent */}
      <path
        d="M20 48 L27 43.5 L33 46.5 L44 39.5"
        fill="none"
        stroke="url(#fa-gold)"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M39.5 39.5 L44 39.5 L44 44"
        fill="none"
        stroke="#fde047"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
