import React from 'react';

const join = (...values) => values.filter(Boolean).join(' ');

export function Ribbon({ variant = 'horizontal', children, className = '', ...props }) {
  const variants = {
    horizontal: 'ab-shape-ribbon-horizontal',
    side: 'ab-shape-ribbon-side',
    bottom: 'ab-shape-ribbon-bottom',
    corner: 'ab-shape-ribbon-corner',
    pointed: 'ab-shape-ribbon-pointed',
    notched: 'ab-shape-ribbon-notched'
  };
  return <span className={join('ab-shape-ribbon', variants[variant] || variants.horizontal, className)} {...props}>{children}</span>;
}

export function InvertedPanel({ as: Element = 'section', children, className = '', ...props }) {
  return <Element className={join('ab-shape-inverted-panel', className)} {...props}>{children}</Element>;
}

export function ThunderMark({ className = '', children, ...props }) {
  return <span className={join('ab-shape-thunder', className)} aria-hidden={props['aria-label'] ? undefined : true} {...props}>{children}</span>;
}

export function CloudHighlight({ as: Element = 'div', children, className = '', ...props }) {
  return <Element className={join('ab-shape-cloud', className)} {...props}>{children}</Element>;
}

export function ShapeTooltip({ content, children, className = '', ...props }) {
  const generatedId = React.useId().replace(/:/g, '');
  const id = props.id || 'shape-tip-' + generatedId;
  return (
    <span className={join('ab-shape-tooltip-wrap', className)} tabIndex={0} aria-describedby={id} {...props}>
      <span className="ab-shape-tooltip-trigger">{children}</span>
      <span className="ab-shape-tooltip" id={id} role="tooltip">{content}</span>
    </span>
  );
}

export function RoundedShapeTooltip({ content, children, className = '', ...props }) {
  const generatedId = React.useId().replace(/:/g, '');
  const id = props.id || 'shape-tip-' + generatedId;
  return (
    <span className={join('ab-shape-tooltip-wrap', 'ab-shape-tooltip-wrap-rounded', className)} tabIndex={0} aria-describedby={id} {...props}>
      <span className="ab-shape-tooltip-trigger">{children}</span>
      <span className="ab-shape-tooltip-rounded" id={id} role="tooltip">{content}</span>
    </span>
  );
}

export function RoundedTab({ as: Element = 'button', children, className = '', ...props }) {
  return <Element className={join('ab-shape-rounded-tab', className)} {...props}>{children}</Element>;
}

export function SignalGraphic({ bars = 5, values, label = 'Activity level', className = '', ...props }) {
  const count = Math.max(1, Math.min(12, Number(bars) || 5));
  const levels = Array.isArray(values) ? values.slice(0, count) : Array.from({ length: count }, (_, index) => (index + 1) / count);
  return (
    <span className={join('ab-shape-signal', className)} role="img" aria-label={label} {...props}>
      {levels.map((value, index) => (
        <span key={index} style={{ '--signal-level': Math.max(0.12, Math.min(1, Number(value) || 0.12)) }} />
      ))}
    </span>
  );
}

export function ShapeFrame({ as: Element = 'div', shape = 'inverted', children, className = '', ...props }) {
  const shapes = {
    inverted: 'ab-shape-inverted-panel',
    cloud: 'ab-shape-cloud'
  };
  return <Element className={join(shapes[shape] || shapes.inverted, className)} {...props}>{children}</Element>;
}
