import Button from '../Button/Button';

export default function ThreeDButton({
  variant = 'solid',
  size = 'md',
  className = '',
  ...props
}) {
  const toneClass = {
    solid: 'border-primary bg-primary text-on-primary hover:brightness-95',
    soft: 'border-primary-200 bg-primary-soft text-primary-900 hover:bg-primary-100',
    muted: 'border-border bg-background text-text hover:bg-border'
  }[variant] || 'border-primary bg-primary text-on-primary hover:brightness-95';
  const sizeClass = size === 'sm' ? 'min-h-9 px-3 py-2 text-xs' : size === 'lg' ? 'min-h-12 px-5 py-3 text-base' : 'min-h-10 px-4 py-2 text-sm';

  return (
    <Button
      {...props}
      variant="3d"
      className={`border shadow-[0_4px_0_0_var(--color-primary)] active:translate-y-1 active:shadow-none ${toneClass} ${sizeClass} ${className}`.trim()}
    />
  );
}
