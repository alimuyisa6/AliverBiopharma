const PROGRESS_RING_PALETTE = [
  'var(--color-primary)',
  'var(--color-accent)',
  'var(--color-success)',
  'var(--color-warning-text)',
  'var(--color-danger)',
  'var(--color-violet-500)',
  'var(--color-teal-500)',
  'var(--color-amber-500)',
];

function hashProgressKey(value) {
  const input = String(value || 'progress');
  let hash = 0;
  for (let index = 0; index < input.length; index += 1) {
    hash = ((hash << 5) - hash) + input.charCodeAt(index);
    hash |= 0;
  }
  return Math.abs(hash);
}

export function getProgressRingColor(key) {
  return PROGRESS_RING_PALETTE[hashProgressKey(key) % PROGRESS_RING_PALETTE.length];
}

export function ProgressRing({
  value = 0, max = 100, size = 'md', variant = 'standard', tone, label, ariaLabel,
}) {
  const safeMax = Number(max) > 0 ? Number(max) : 100;
  const safeValue = Math.min(safeMax, Math.max(0, Number(value) || 0));
  const progress = Math.round((safeValue / safeMax) * 100);
  const sizeClass = { sm: 'h-10 w-10 text-[10px]', md: 'h-14 w-14 text-xs', lg: 'h-20 w-20 text-sm', xl: 'h-24 w-24 text-base' }[size] || 'h-14 w-14 text-xs';
  const ringColor = getProgressRingColor(tone);
  const circumference = 2 * Math.PI * 42;
  const ringOffset = circumference * (1 - progress / 100);
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full ${sizeClass}`}
      role="progressbar"
      aria-valuenow={safeValue}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-label={ariaLabel || `${progress}% complete`}
    >
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r="42" fill="none" stroke="var(--color-border)" strokeWidth={variant === 'thin' ? 7 : 10} />
        <circle cx="50" cy="50" r="42" fill="none" stroke={ringColor} strokeWidth={variant === 'thin' ? 7 : 10} strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={ringOffset} />
      </svg>
      <span className="relative z-10 font-bold text-text">{label ?? `${progress}%`}</span>
    </span>
  );
}

export default function ProgressBar({ value = 0, max = 100, variant = 'primary', showLabel, size, ariaLabel }) {
  const safeMax = Number(max) > 0 ? Number(max) : 100;
  const numericValue = Number(value);
  const pct = Math.min(100, Math.max(0, (Number.isFinite(numericValue) ? numericValue : 0) / safeMax * 100));
  const variantKey = variant.replace(/^progress-/, '');
  const supportedVariants = ['primary', 'secondary', 'success', 'warning', 'danger', 'info', 'violet', 'teal', 'amber'];
  const colorVariant = supportedVariants.includes(variantKey) ? variantKey : 'primary';
  return (
    <div className={`ab-progress-shell ${size === 'sm' ? 'ab-progress-shell--small' : ''}`}>
      <progress
        className={`ab-progress-bar ab-progress-bar--${colorVariant}`}
        value={pct}
        max="100"
        aria-label={ariaLabel || `${Math.round(pct)}% complete`}
      />
      {showLabel && <span className="ab-progress-label">{Math.round(pct)}%</span>}
    </div>
  );
}
