import { Link } from 'react-router-dom';
import Button from '../Button/Button';
import Icon from '../Icon/Icon';
import { UI } from '../../design-system';

export default function SplitCard({
  image,
  fallbackImage,
  title,
  subtitle,
  badge,
  badgeVariant = 'primary',
  link,
  buttonText = 'View',
  onButtonClick,
  className = ''
}) {
  const badgeStyle = {
    primary: 'bg-primary-700 text-white',
    secondary: 'bg-secondary-600 text-primary-900',
    success: 'bg-secondary-700 text-white',
    warning: 'bg-primary-100 text-primary-800',
    danger: 'bg-[color:var(--color-danger)] text-white'
  }[badgeVariant] || 'bg-primary-900 text-white';

  return (
    <article className={`${UI.mediaCard} ${className}`}>
      <Link to={link} className="relative block aspect-[16/9] overflow-hidden bg-background focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600">
        <img src={image || fallbackImage} alt={title} loading="lazy" className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.03]" />
        {badge && <span className={`absolute left-3 top-3 inline-flex rounded-full px-3 py-1 text-xs font-bold ${badgeStyle}`}>{badge}</span>}
      </Link>
      <div className={UI.mediaCardBody}>
        <div className="min-w-0">
          <h3 className="text-lg font-bold leading-7 text-primary-900">{title}</h3>
          {subtitle && <p className="mt-2 text-sm leading-6 text-muted">{subtitle}</p>}
        </div>
        {onButtonClick ? (
          <Button size="sm" variant="primary" onClick={onButtonClick} className="mt-auto self-start">
            {buttonText} <Icon name="arrow-right" />
          </Button>
        ) : (
          <Link to={link} className="mt-auto inline-flex min-h-9 items-center justify-center gap-2 self-start rounded-lg bg-primary-700 px-3 py-2 text-xs font-bold text-white transition hover:bg-primary-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600">
            {buttonText} <Icon name="arrow-right" />
          </Link>
        )}
      </div>
    </article>
  );
}