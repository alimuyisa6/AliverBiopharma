import Icon from '../Icon/Icon';
import { UI } from '../../design-system';

const BADGE_STYLES = {
  primary: 'bg-primary-50 text-primary-800 ring-1 ring-primary-100',
  secondary: 'bg-secondary-50 text-secondary-800 ring-1 ring-secondary-100',
  success: 'bg-secondary-50 text-secondary-800 ring-1 ring-secondary-100',
  warning: 'bg-primary-100 text-primary-800 ring-1 ring-primary-200',
  danger: 'bg-[color:color-mix(in_srgb,var(--color-danger)_12%,white)] text-[color:var(--color-danger)] ring-1 ring-[color:color-mix(in_srgb,var(--color-danger)_28%,white)]',
  info: 'bg-primary-50 text-primary-800 ring-1 ring-primary-100',
  accent: 'bg-secondary-50 text-secondary-800 ring-1 ring-secondary-100',
  outline: 'border border-border bg-surface text-foreground',
  neutral: 'bg-background text-foreground'
};

export default function Badge({ children, variant = 'primary', icon, className = '' }) {
  return (
    <span className={`${UI.badgeBase} ${BADGE_STYLES[variant] || BADGE_STYLES.primary} ${className}`.trim()}>
      {icon && <Icon name={icon} className="h-3.5 w-3.5 shrink-0" />}
      {children}
    </span>
  );
}
