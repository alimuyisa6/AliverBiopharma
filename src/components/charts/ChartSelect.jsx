import { Icon } from '../../design-system.jsx';

export default function ChartSelect({
  value,
  onChange,
  options = [],
  ariaLabel = 'Select chart range',
  icon = null
}) {
  return (
    <label className="relative inline-flex min-w-0 items-center">
      {icon && <span className="pointer-events-none absolute right-3 inline-flex h-4 w-4 items-center justify-center text-muted" aria-hidden="true">{icon}</span>}
      <select value={value} onChange={(event) => onChange(event.target.value)} aria-label={ariaLabel} className="block min-h-12 w-full min-w-0 rounded-xl border border-border bg-surface px-4 py-3 pr-10 text-base text-text shadow-sm outline-none transition hover:border-border focus:border-primary-500 focus:ring-4 focus:ring-primary-100 disabled:cursor-not-allowed disabled:bg-background disabled:text-muted">
        {options.map((option) => {
          const item = typeof option === 'string'
            ? { value: option, label: option }
            : option;

          return (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          );
        })}
      </select>
      <span className="pointer-events-none absolute right-3 inline-flex h-4 w-4 items-center justify-center text-muted" aria-hidden="true">
        <Icon name="chevronDown" size={16} aria-hidden="true" />
      </span>
    </label>
  );
}