import Icon from '../Icon/Icon';
import { UI } from '../../design-system';

const STAT_TONES = {
  violet: 'border-violet-200 bg-violet-50 [&>span]:bg-violet-100 [&>span]:text-violet-800 [&>div:nth-child(2)]:text-violet-900',
  teal: 'border-teal-200 bg-teal-50 [&>span]:bg-teal-100 [&>span]:text-teal-800 [&>div:nth-child(2)]:text-teal-900',
  amber: 'border-amber-200 bg-amber-50 [&>span]:bg-amber-100 [&>span]:text-amber-800 [&>div:nth-child(2)]:text-amber-900',
};

export default function StatCard({ icon, value, label, color }) {
  return (
    <div className={`${UI.statCard} ${STAT_TONES[color] || ''}`}>
      {icon && <span className={UI.statCardIcon}><Icon name={icon === 'dna' ? 'microscope' : icon} className={`h-6 w-6 ${color ? `ab-stat-icon--${color}` : ""}`} /></span>}
      <div className={UI.statCardValue}>{value}</div>
      <div className={UI.statCardLabel}>{label}</div>
    </div>
  );
}