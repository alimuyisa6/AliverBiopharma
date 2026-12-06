import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import lottie from 'lottie-web';

export default function NotFoundPage() {
  const animationRef = useRef(null);

  useEffect(() => {
    const container = animationRef.current;
    if (!container) return undefined;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const animation = lottie.loadAnimation({
      container,
      renderer: 'svg',
      loop: true,
      autoplay: !prefersReducedMotion.matches,
      path: '/animations/404-lost-kitten.json',
      rendererSettings: {
        preserveAspectRatio: 'xMidYMid meet',
        progressiveLoad: true
      }
    });

    if (prefersReducedMotion.matches) {
      animation.addEventListener('DOMLoaded', () => animation.goToAndStop(0, true));
    }

    return () => animation.destroy();
  }, []);

  return (
    <main
      className="flex min-h-[70vh] w-full items-center justify-center overflow-hidden bg-background px-5 py-12 sm:py-16"
      aria-labelledby="ab-not-found-title"
    >
      <div className="mx-auto grid w-full max-w-5xl items-center gap-5 text-center lg:grid-cols-[1.1fr_0.9fr] lg:gap-10 lg:text-left">
        <div className="order-1 flex w-full items-center justify-center lg:order-2">
          <div
            ref={animationRef}
            className="aspect-square w-full max-w-[430px] sm:max-w-[500px]"
            role="img"
            aria-label="A little kitten sitting beneath the number 404"
          />
        </div>

        <div className="order-2 mx-auto flex max-w-xl flex-col items-center lg:order-1 lg:mx-0 lg:items-start">
          <span className="mb-4 inline-flex items-center gap-2 rounded-full bg-secondary-100 px-4 py-2 text-xs font-extrabold uppercase tracking-[0.16em] text-primary-900">
            <span className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
            Page not found
          </span>
          <h1
            id="ab-not-found-title"
            className="text-3xl font-extrabold leading-tight tracking-tight text-primary-950 sm:text-4xl lg:text-5xl"
          >
            Looks like this little one is lost.
          </h1>
          <p className="mt-4 max-w-md text-base leading-7 text-slate-600 sm:text-lg">
            We couldn’t find the page you were looking for. It may have moved, or the link may be out of date.
          </p>
          <Link
            to="/"
            className="mt-8 inline-flex min-h-12 items-center justify-center gap-3 rounded-xl bg-primary-700 px-7 py-3 font-bold text-white no-underline shadow-lg shadow-primary-900/15 transition hover:-translate-y-0.5 hover:bg-primary-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary-700"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m3 10 9-7 9 7" />
              <path d="M5 9v11h14V9M9 20v-6h6v6" />
            </svg>
            Back to home
          </Link>
        </div>
      </div>
    </main>
  );
}
