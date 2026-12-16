import React, { useId } from 'react';
import { useAppTheme } from '../context/ThemeContext';

export interface CronsLogoProps {
  mode?: 'auto' | 'light' | 'dark';
  className?: string;
  showTagline?: boolean;
  alt?: string;
}

/**
 * Transparent Crons vector emblem + wordmark + tagline using an SVG mask cutout
 * around the diagonal arrow so it blends seamlessly onto light or dark surfaces.
 */
const CronsLogo: React.FC<CronsLogoProps> = ({
  mode = 'auto',
  className = 'h-12 w-auto',
  showTagline = true,
  alt = 'Crons Logo',
}) => {
  const { isDarkMode } = useAppTheme();
  const maskId = `crons-arrow-cutout-${useId().replace(/:/g, '')}`;

  const resolvedMode = mode === 'auto' ? (isDarkMode ? 'dark' : 'light') : mode;
  const isDark = resolvedMode === 'dark';

  const primaryInk = isDark ? '#EEEEEE' : '#3E0F8D';
  const secondaryLoop = '#9564DD';
  const barsColor = isDark ? '#E4DA72' : '#9564DD';
  const arrowFill = '#E4DA72';
  const arrowStroke = isDark ? 'none' : '#3E0F8D';
  const dividerColor = isDark ? '#E4DA72' : '#9564DD';

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={showTagline ? '60 185 1170 290' : '60 205 1170 225'}
      className={className}
      role="img"
      aria-label={alt}
      fill="none"
    >
      <defs>
        <mask
          id={maskId}
          maskUnits="userSpaceOnUse"
          maskContentUnits="userSpaceOnUse"
          x="0"
          y="0"
          width="1280"
          height="560"
        >
          <rect x="0" y="0" width="1280" height="560" fill="#FFFFFF" />
          <g transform="translate(246,378) rotate(-45)">
            <g fill="#000000" stroke="#000000" strokeWidth="26" strokeLinejoin="round">
              <rect x="0" y="-17" width="150" height="34" rx="6" />
              <polygon points="128,-50 205,0 128,50" />
            </g>
          </g>
        </mask>
      </defs>

      {/* Infinity emblem + equalizer bars masked cleanly behind diagonal arrow */}
      <g mask={`url(#${maskId})`}>
        <g fill="none" strokeWidth="38" strokeLinecap="butt">
          <path
            d="M300 320 C230 220 90 220 90 320 C90 420 230 420 300 320"
            stroke={primaryInk}
          />
          <path
            d="M300 320 C355 255 440 255 440 320 C440 385 355 385 300 320"
            stroke={secondaryLoop}
          />
        </g>
        <g fill={barsColor}>
          <rect x="128" y="318" width="24" height="34" rx="12" />
          <rect x="166" y="292" width="24" height="60" rx="12" />
          <rect x="204" y="264" width="24" height="88" rx="12" />
        </g>
      </g>

      {/* Diagonal rising arrow */}
      <g transform="translate(246,378) rotate(-45)">
        <g
          fill={arrowFill}
          stroke={arrowStroke}
          strokeWidth={isDark ? 0 : 5}
          strokeLinejoin="round"
        >
          <rect x="0" y="-17" width="150" height="34" rx="6" />
          <polygon points="128,-50 205,0 128,50" />
        </g>
      </g>

      {/* Crons wordmark */}
      <g
        transform="translate(490,15)"
        fill="none"
        stroke={primaryInk}
        strokeWidth="32"
        strokeLinecap="butt"
      >
        <path d="M115.4 266.9 A57 57 0 1 0 115.4 343.1" />
        <path d="M184 232 V378" />
        <path d="M184 322 C184 275 209 248 246 248" />
        <path d="M360.5 251.4 A57 57 0 1 1 321.5 251.4" />
        <path d="M341 226 V292" strokeWidth="16" strokeLinecap="round" />
        <path d="M452 378 V305 A57 57 0 0 1 566 305 V378" />
        <path
          transform="translate(614,0)"
          d="M90 265 C80 250 60 248 50 248 C25 248 12 262 12 277 C12 305 88 300 88 337 C88 355 72 362 50 362 C30 362 15 356 6 344"
        />
        <circle cx="341" cy="326" r="15" fill={barsColor} stroke="none" />
      </g>

      {showTagline && (
        <text
          x="490"
          y="446"
          fontFamily="'Plus Jakarta Sans', 'Inter', Helvetica, Arial, sans-serif"
          fontSize="20"
          fontWeight="600"
          letterSpacing="2.4"
          fill={primaryInk}
        >
          IT SERVICES{'\u00A0\u00A0'}
          <tspan fill={dividerColor} fontWeight="700">
            /
          </tspan>
          {'\u00A0\u00A0'}DIGITAL MARKETING{'\u00A0\u00A0'}
          <tspan fill={dividerColor} fontWeight="700">
            /
          </tspan>
          {'\u00A0\u00A0'}AUDIO DEVICES
        </text>
      )}
    </svg>
  );
};

export default CronsLogo;
