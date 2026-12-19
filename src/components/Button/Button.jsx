import { forwardRef } from 'react';
import Icon from '../Icon/Icon';
import Spinner from '../Spinner/Spinner';
import { UI } from '../../design-system';

const variantStyles = {
  primary: 'ab-btn-primary',
  secondary: 'ab-btn-outline',
  ghost: 'ab-btn-quiet',
  danger: 'ab-btn-danger',
  outline: 'ab-btn-outline',
  success: 'border border-success bg-success text-white shadow-sm hover:brightness-95',
  link: 'bg-transparent px-0 text-primary-700 underline underline-offset-4 hover:text-primary-900',
  warm: 'ab-btn-secondary',
  gradient: 'ab-btn-primary',
  info: 'border border-primary bg-primary text-on-primary shadow-sm hover:brightness-95',
  warning: 'border border-warning bg-warning text-on-warning shadow-sm hover:brightness-95',
  dark: 'bg-section-deep text-white shadow-sm hover:brightness-95',
  light: 'bg-background text-text hover:bg-border',
  muted: 'bg-background text-text hover:bg-border',
  '3d': 'relative isolate translate-y-0 bg-primary text-on-primary shadow-[0_5px_0_0_var(--color-primary)] transition-transform active:translate-y-1 active:shadow-none'
};

const Button = forwardRef(function Button(
  {
    children,
    variant = 'primary',
    size,
    icon,
    iconRight,
    loading = false,
    loadingContext = 'default',
    loadingLabel,
    status = null,
    radius,
    flat = false,
    className = '',
    type = 'button',
    disabled = false,
    ...props
  },
  ref
) {
  const classes = [
    UI.buttonBase,
    variantStyles[variant] || variantStyles.primary,
    size === 'lg' && 'min-h-12 px-5 py-3 text-base',
    radius === 'square' && 'rounded-md',
    radius === 'sm' && 'rounded-lg',
    radius === 'pill' && 'rounded-full',
    radius === 'wavy' && 'rounded-[1.25rem_0.5rem_1.25rem_0.5rem]',
    flat && 'shadow-none',
    loading && 'cursor-wait',
    status === 'success' && 'border border-success-border bg-success-soft text-secondary-800 hover:brightness-95',
    status === 'error' && 'border border-danger-border bg-danger-soft text-danger-text hover:brightness-95',
    !children && icon && 'h-10 w-10 px-0',
    className,
    '!w-auto'
  ].filter(Boolean).join(' ');

  const safeIcon = icon === 'dna' ? 'microscope' : icon;
  const safeIconRight = iconRight === 'dna' ? 'microscope' : iconRight;

  if (variant === '3d') {
    return (
      <button
        ref={ref}
        type={type}
        className={classes}
        disabled={loading || disabled}
        aria-busy={loading || undefined}
        {...props}
      >
        <span className="relative z-10 inline-flex items-center justify-center gap-2">
          {loading && <Spinner size="sm" context={loadingContext} variant="3d" />}
          {status === 'success' && <Icon name="circle-check" />}
          {status === 'error' && <Icon name="circle-xmark" />}
          {safeIcon && !loading && !status && <Icon name={safeIcon} />}
          {children && <span>{loading && loadingLabel ? loadingLabel : children}</span>}
          {safeIconRight && !loading && <Icon name={safeIconRight} />}
        </span>
      </button>
    );
  }

  return (
    <button
      ref={ref}
      type={type}
      className={classes}
      disabled={loading || disabled}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && <Spinner size="sm" context={loadingContext} variant={variant} />}
      {status === 'success' && <Icon name="circle-check" />}
      {status === 'error' && <Icon name="circle-xmark" />}
      {safeIcon && !loading && !status && <Icon name={safeIcon} />}
      {children && <span>{loading && loadingLabel ? loadingLabel : children}</span>}
      {safeIconRight && !loading && <Icon name={safeIconRight} />}
    </button>
  );
});

export default Button;
