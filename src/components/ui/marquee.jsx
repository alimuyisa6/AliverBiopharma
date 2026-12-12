import { useEffect, useRef } from 'react';

export function Marquee({ className = '', reverse = false, pauseOnHover = false, children, vertical = false, repeat = 2, speed = 'normal', ...props }) {
  const trackRef = useRef(null);
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return undefined;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotion = () => track.classList.toggle('is-motion-paused', media.matches);
    updateMotion();
    media.addEventListener?.('change', updateMotion);
    return () => media.removeEventListener?.('change', updateMotion);
  }, []);
  const speedClass = ({ slow: 'ab-marquee--slow', normal: 'ab-marquee--normal', fast: 'ab-marquee--fast' })[speed] || 'ab-marquee--normal';
  return (
    <div {...props} className={`ab-marquee w-full overflow-hidden ${vertical ? 'h-full ab-marquee--vertical' : ''} ${className}`.trim()}>
      <div ref={trackRef} className={`ab-marquee-track flex w-max gap-4 ${vertical ? 'flex-col' : 'flex-row'} ${speedClass} ${vertical ? 'is-vertical' : ''} ${reverse ? 'is-reversed' : ''} ${pauseOnHover ? 'pause-on-hover' : ''} motion-reduce:animate-none`}>
        {Array.from({ length: Math.max(2, repeat) }, (_, index) => (
          <div className={vertical ? 'flex shrink-0 flex-col gap-4' : 'flex shrink-0 flex-row gap-4'} key={index} aria-hidden={index > 0 ? 'true' : undefined}>{children}</div>
        ))}
      </div>
    </div>
  );
}
