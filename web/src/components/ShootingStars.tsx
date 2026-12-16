import React from 'react';

interface StarSpec {
  id: string;
  top: string;
  left: string;
  tail: number;
  duration: string;
  delay: string;
  distance: string;
}

interface TwinkleSpec {
  id: string;
  top: string;
  left: string;
  size: number;
  duration: string;
  delay: string;
}

const WHITE_MINI_STARS: ReadonlyArray<StarSpec> = [
  { id: 'wm-1', top: '-6%', left: '4%', tail: 62, duration: '3.4s', delay: '0s', distance: '960px' },
  { id: 'wm-2', top: '8%', left: '-10%', tail: 54, duration: '4.1s', delay: '0.6s', distance: '1040px' },
  { id: 'wm-3', top: '-8%', left: '22%', tail: 68, duration: '3.8s', delay: '1.3s', distance: '980px' },
  { id: 'wm-4', top: '18%', left: '-12%', tail: 48, duration: '4.4s', delay: '2.1s', distance: '1100px' },
  { id: 'wm-5', top: '-4%', left: '40%', tail: 58, duration: '3.6s', delay: '2.8s', distance: '920px' },
  { id: 'wm-6', top: '32%', left: '-10%', tail: 52, duration: '4.2s', delay: '0.9s', distance: '960px' },
  { id: 'wm-7', top: '-10%', left: '56%', tail: 70, duration: '3.9s', delay: '3.5s', distance: '860px' },
  { id: 'wm-8', top: '4%', left: '14%', tail: 50, duration: '4.6s', delay: '4.2s', distance: '940px' },
  { id: 'wm-9', top: '26%', left: '2%', tail: 64, duration: '3.7s', delay: '1.8s', distance: '920px' },
  { id: 'wm-10', top: '-5%', left: '30%', tail: 46, duration: '4.3s', delay: '5.0s', distance: '950px' },
  { id: 'wm-11', top: '14%', left: '28%', tail: 66, duration: '3.5s', delay: '3.1s', distance: '880px' },
  { id: 'wm-12', top: '42%', left: '-12%', tail: 56, duration: '4.0s', delay: '2.4s', distance: '940px' },
  { id: 'wm-13', top: '2%', left: '68%', tail: 60, duration: '3.8s', delay: '1.1s', distance: '760px' },
  { id: 'wm-14', top: '22%', left: '46%', tail: 72, duration: '4.5s', delay: '4.7s', distance: '820px' },
];

const AMBIENT_TWINKLES: ReadonlyArray<TwinkleSpec> = [
  { id: 'tw-1', top: '8%', left: '12%', size: 2, duration: '3.2s', delay: '0.2s' },
  { id: 'tw-2', top: '14%', left: '34%', size: 1.5, duration: '4.4s', delay: '1.1s' },
  { id: 'tw-3', top: '6%', left: '58%', size: 2, duration: '3.8s', delay: '0.7s' },
  { id: 'tw-4', top: '19%', left: '78%', size: 2.5, duration: '4.8s', delay: '2.2s' },
  { id: 'tw-5', top: '28%', left: '18%', size: 1.5, duration: '3.5s', delay: '1.6s' },
  { id: 'tw-6', top: '34%', left: '88%', size: 2, duration: '4.1s', delay: '0.4s' },
  { id: 'tw-7', top: '46%', left: '9%', size: 2, duration: '3.9s', delay: '2.5s' },
  { id: 'tw-8', top: '54%', left: '92%', size: 1.5, duration: '4.5s', delay: '1.9s' },
  { id: 'tw-9', top: '64%', left: '22%', size: 2.5, duration: '3.6s', delay: '0.9s' },
  { id: 'tw-10', top: '72%', left: '76%', size: 2, duration: '4.2s', delay: '2.8s' },
  { id: 'tw-11', top: '82%', left: '14%', size: 1.5, duration: '3.7s', delay: '1.4s' },
  { id: 'tw-12', top: '88%', left: '62%', size: 2, duration: '4.6s', delay: '0.5s' },
  { id: 'tw-13', top: '12%', left: '91%', size: 1.5, duration: '3.3s', delay: '2.0s' },
  { id: 'tw-14', top: '41%', left: '74%', size: 2, duration: '4.9s', delay: '1.3s' },
  { id: 'tw-15', top: '77%', left: '42%', size: 1.5, duration: '3.4s', delay: '2.7s' },
  { id: 'tw-16', top: '91%', left: '84%', size: 2, duration: '4.0s', delay: '0.8s' },
];

export interface ShootingStarsProps {
  variant?: 'white-mini' | 'accent';
  className?: string;
}

/**
 * Diagonal glowing shooting stars streaking from left-top to right-bottom.
 */
const ShootingStars: React.FC<ShootingStarsProps> = ({ variant = 'white-mini', className = '' }) => {
  const isMini = variant === 'white-mini';

  return (
    <div
      className={`pointer-events-none select-none fixed inset-0 overflow-hidden ${className}`}
      aria-hidden="true"
    >
      {/* Twinkling ambient white stars */}
      {AMBIENT_TWINKLES.map((dot) => (
        <span
          key={dot.id}
          className="absolute rounded-full bg-white"
          style={{
            top: dot.top,
            left: dot.left,
            width: `${dot.size}px`,
            height: `${dot.size}px`,
            boxShadow: '0 0 6px 1px rgba(255, 255, 255, 0.65)',
            animation: `twinkle-star ${dot.duration} ease-in-out ${dot.delay} infinite`,
          }}
        />
      ))}

      {/* 14 white glowing shooting stars moving left-top -> right-bottom */}
      {WHITE_MINI_STARS.map((star, index) => {
        const accentTail =
          !isMini && index % 3 === 1
            ? 'rgba(96, 165, 250, 0.92)'
            : !isMini && index % 3 === 2
              ? 'rgba(52, 211, 153, 0.92)'
              : 'rgba(255, 255, 255, 0.98)';

        const tailWidth = isMini ? star.tail : star.tail + 75;

        return (
          <div
            key={star.id}
            className="absolute pointer-events-none"
            style={{
              top: star.top,
              left: star.left,
              transform: 'rotate(45deg)',
              transformOrigin: 'left center',
            }}
          >
            <div
              className="shooting-star-item flex items-center opacity-0"
              style={{
                '--star-distance': star.distance,
                animation: `shooting-star-diag ${star.duration} linear ${star.delay} infinite`,
                willChange: 'transform, opacity',
              }}
            >
              {/* Trailing glowing tail (left-top behind the head) */}
              <span
                className="block rounded-full"
                style={{
                  width: `${tailWidth}px`,
                  height: isMini ? '1.75px' : '2.25px',
                  background: `linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.42) 55%, ${accentTail} 100%)`,
                  boxShadow: '0 0 10px rgba(255, 255, 255, 0.45)',
                }}
              />
              {/* Leading white glowing head (moves toward right-bottom) */}
              <span
                className="w-1.5 h-1.5 rounded-full bg-white shrink-0 -ml-0.5"
                style={{
                  boxShadow:
                    '0 0 8px 2px rgba(255, 255, 255, 0.98), 0 0 18px 5px rgba(255, 255, 255, 0.5)',
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default ShootingStars;
