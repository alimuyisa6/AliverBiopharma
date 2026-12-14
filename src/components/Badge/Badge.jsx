import Icon from '../Icon/Icon';
import { UI } from '../../design-system';

const BADGE_STYLES = {
  primary: 'bg-primary-50 text-primary-800 ring-1 ring-primary-100',
  secondary: 'bg-secondary-50 text-secondary-800 ring-1 ring-secondary-100',
  success: 'bg-secondary-50 text-secondary-800 ring-1 ring-secondary-100',
  warning: 'bg-[#EEE9E1] text-[#88765B] ring-1 ring-[#E2DACE]',
  danger: 'bg-[#EEE8E6] text-[#8B6568] ring-1 ring-[#E2D8D5]',
  info: 'bg-primary-50 text-primary-800 ring-1 ring-primary-100',
  accent: 'bg-secondary-50 text-secondary-800 ring-1 ring-secondary-100',
  outline: 'border border-slate-200 bg-white text-slate-700',
  neutral: 'bg-slate-100 text-slate-700'
};

export default function Badge({ children, variant = 'primary', icon, className = '' }) {
  return (
    <span className={`${UI.badgeBase} ${BADGE_STYLES[variant] || BADGE_STYLES.primary} ${className}`.trim()}>
      {icon && <Icon name={icon} className="h-3.5 w-3.5 shrink-0" />}
      {children}
    </span>
  );
}
