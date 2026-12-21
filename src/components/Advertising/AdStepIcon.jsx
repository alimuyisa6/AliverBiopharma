import Icon from '../Icon/Icon';

const ICON_NAMES = Object.freeze({
  organisation: 'building',
  campaign: 'document',
  audience: 'users',
  placement: 'layers',
  review: 'security',
  reach: 'target',
});

export default function AdStepIcon({ name, size = 28, className = '' }) {
  const iconName = ICON_NAMES[name];
  if (!iconName) return null;
  return <Icon name={iconName} size={size} className={className} />;
}
