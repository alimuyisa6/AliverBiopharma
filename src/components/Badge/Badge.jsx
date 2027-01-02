import Icon from '../Icon/Icon';
import { UI } from '../../design-system';

const BADGE_STYLES = {
  primary: 'bg-primary-50 text-primary-800 ring-1 ring-primary-100',
  secondary: 'bg-background text-muted ring-1 ring-border',
  success: 'bg-success-soft text-secondary-800 ring-1 ring-success-border',
  warning: 'bg-warning-soft text-text ring-1 ring-warning-border',
  danger: 'bg-danger-soft text-danger-text ring-1 ring-danger-border',
  info: 'bg-primary-50 text-primary-800 ring-1 ring-primary-100',
  accent: 'bg-accent-soft text-text ring-1 ring-accent/30',
  violet: 'bg-violet-100 text-violet-800 ring-1 ring-violet-200',
  teal: 'bg-teal-100 text-teal-800 ring-1 ring-teal-200',
  amber: 'bg-amber-100 text-amber-800 ring-1 ring-amber-200',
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
