import { X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

export function UpgradeBanner({
  buttonText = 'Explore plans',
  description = 'Get more from every study session. Subscribe to an AliverBiopharm plan for expanded access to learning resources, quizzes and study tools.',
  onClose,
  onClick,
  className = '',
}) {
  const reduceMotion = useReducedMotion();

  return (
    <AnimatePresence>
      <motion.aside
        initial={reduceMotion ? false : { opacity: 0, y: -18 }}
        animate={{ opacity: 1, y: 0 }}
        exit={reduceMotion ? undefined : { opacity: 0, y: -12 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className={`relative z-50 w-full border-b border-primary-200 bg-primary-50 px-3 py-2.5 text-primary-900 sm:px-6 ${className}`}
        aria-label="Subscription offer"
      >
        <div className="mx-auto flex w-full max-w-7xl items-center justify-center gap-3 pr-8 sm:justify-between sm:gap-5 sm:pr-10">
          <p className="m-0 min-w-0 flex-1 text-center text-xs font-medium leading-5 text-primary-900 sm:text-left sm:text-sm">
            {description}
          </p>
          <motion.button
            type="button"
            onClick={onClick}
            whileHover={reduceMotion ? undefined : { scale: 1.04 }}
            whileTap={reduceMotion ? undefined : { scale: 0.97 }}
            className="inline-flex shrink-0 items-center justify-center rounded-md bg-primary-700 px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-primary-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-700 sm:px-4 sm:text-sm"
          >
            {buttonText}
          </motion.button>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Dismiss subscription offer"
            className="absolute right-2 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-primary-800 transition-colors hover:bg-primary-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-700 sm:right-4"
          >
            <X size={17} aria-hidden="true" />
          </button>
        )}
      </motion.aside>
    </AnimatePresence>
  );
}

export default UpgradeBanner;
