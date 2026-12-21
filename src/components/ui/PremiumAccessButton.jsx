
import Icon from '../Icon/Icon';

export default function PremiumAccessButton({ loading = false, onClick, children = 'Premium download', disabled = false }) {
  return (
    <button
      type="button"
      className={`group inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm font-bold text-amber-900 shadow-sm transition hover:border-amber-300 hover:bg-amber-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600 disabled:cursor-wait disabled:opacity-60`}
      onClick={onClick}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
    >
      <Icon name="lock" size="sm" className="shrink-0" />
      <span>{loading ? 'Checking access…' : children}</span>
    </button>
  );
}
