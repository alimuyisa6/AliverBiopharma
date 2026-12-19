import Icon from '../Icon/Icon';

const TOAST_BADGE_STYLES = {
  primary: 'bg-primary-soft text-primary-800 ring-1 ring-primary-100',
  secondary: 'bg-success-soft text-secondary-800 ring-1 ring-success-border',
  success: 'bg-success-soft text-secondary-800 ring-1 ring-success-border',
  warning: 'bg-warning-soft text-text ring-1 ring-warning-border',
  danger: 'bg-danger-soft text-danger-text ring-1 ring-danger-border',
  error: 'bg-danger-soft text-danger-text ring-1 ring-danger-border',
  info: 'bg-primary-soft text-primary-800 ring-1 ring-primary-100',
  accent: 'bg-accent-soft text-text ring-1 ring-accent/30',
  neutral: 'bg-background text-text'
};

export default function Badge({ children, variant = 'primary', icon, className = '' }) {
  return (
    <span className={`inline-flex min-h-6 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold leading-4 ${TOAST_BADGE_STYLES[variant] || TOAST_BADGE_STYLES.primary} ${className}`.trim()}>
      {icon && <Icon name={icon} className="h-3.5 w-3.5 shrink-0" />}
      {children}
    </span>
  );
}
