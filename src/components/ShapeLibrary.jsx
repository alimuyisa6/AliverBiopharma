import React from 'react';

const join = (...values) => values.filter(Boolean).join(' ');
const toneProps = (tone) => ({ 'data-tone': tone });

export function Ribbon({ variant = 'horizontal', tone = 'blue', children, className = '', ...props }) {
  const variants = {
    horizontal: 'ab-shape-ribbon-horizontal',
    side: 'ab-shape-ribbon-side',
    bottom: 'ab-shape-ribbon-bottom',
    corner: 'ab-shape-ribbon-corner',
    pointed: 'ab-shape-ribbon-pointed',
    notched: 'ab-shape-ribbon-notched'
  };
  return <span className={join('ab-shape-ribbon', variants[variant] || variants.horizontal, className)} {...toneProps(tone)} {...props}>{children}</span>;
}

export function InvertedPanel({ as: Element = 'section', tone = 'navy', children, className = '', ...props }) {
  return <Element className={join('ab-shape-inverted-panel', className)} {...toneProps(tone)} {...props}>{children}</Element>;
}

export function ThunderMark({ tone = 'orange', className = '', children, ...props }) {
  return <span className={join('ab-shape-thunder', className)} {...toneProps(tone)} aria-hidden={props['aria-label'] ? undefined : true} {...props}>{children}</span>;
}

export function CloudHighlight({ as: Element = 'div', tone = 'cyan', children, className = '', ...props }) {
  return <Element className={join('ab-shape-cloud', className)} {...toneProps(tone)} {...props}>{children}</Element>;
}

export function ShapeTooltip({ content, tone = 'navy', children, className = '', ...props }) {
  const generatedId = React.useId().replace(/:/g, '');
  const id = props.id || 'shape-tip-' + generatedId;
  return (
    <span className={join('ab-shape-tooltip-wrap', className)} {...toneProps(tone)} tabIndex={0} aria-describedby={id} {...props}>
      <span className="ab-shape-tooltip-trigger">{children}</span>
      <span className="ab-shape-tooltip" id={id} role="tooltip">{content}</span>
    </span>
  );
}

export function RoundedShapeTooltip({ content, tone = 'orange', children, className = '', ...props }) {
  const generatedId = React.useId().replace(/:/g, '');
  const id = props.id || 'shape-tip-' + generatedId;
  return (
    <span className={join('ab-shape-tooltip-wrap', 'ab-shape-tooltip-wrap-rounded', className)} {...toneProps(tone)} tabIndex={0} aria-describedby={id} {...props}>
      <span className="ab-shape-tooltip-trigger">{children}</span>
      <span className="ab-shape-tooltip-rounded" id={id} role="tooltip">{content}</span>
    </span>
  );
}

export function RoundedTab({ as: Element = 'button', tone = 'blue', children, className = '', ...props }) {
  return <Element className={join('ab-shape-rounded-tab', className)} {...toneProps(tone)} {...props}>{children}</Element>;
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

export function ShapeFrame({ as: Element = 'div', shape = 'inverted', tone = 'navy', children, className = '', ...props }) {
  const shapes = {
    inverted: 'ab-shape-inverted-panel',
    cloud: 'ab-shape-cloud'
  };
  return <Element className={join(shapes[shape] || shapes.inverted, className)} {...toneProps(tone)} {...props}>{children}</Element>;
}
