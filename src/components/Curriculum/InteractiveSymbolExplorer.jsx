import { useMemo, useState } from 'react';
import Icon from '../Icon/Icon';
import { UI } from '../../design-system';

function safeMediaUrl(value) {
  const url = String(value || '').trim();
  return url.startsWith('/') || /^https:\/\//i.test(url) ? url : '';
}

export default function InteractiveSymbolExplorer({ config }) {
  const symbols = useMemo(() => Array.isArray(config?.symbols)
    ? config.symbols.filter((item) => item && String(item.label || '').trim()).slice(0, 80)
    : [], [config]);
  const [activeId, setActiveId] = useState(() => symbols[0]?.id || symbols[0]?.label || '');
  const active = symbols.find((item) => String(item.id || item.label) === String(activeId)) || symbols[0] || null;
  const imageUrl = safeMediaUrl(config?.image_url);

  if (!symbols.length) {
    return (
      <div className={UI.interactiveExplorerEmpty}>
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-primary-700"><Icon name="atom" className="h-6 w-6" /></span>
        <div className="min-w-0">
          <strong className="text-sm font-bold leading-5 text-slate-900">Interactive explorer is being prepared</strong>
          <p className="mt-1 text-sm leading-6 text-slate-600">This lesson will show its labelled visual explorer here once the learning diagram and symbol descriptions have been reviewed and published.</p>
        </div>
      </div>
    );
  }

  return (
    <div className={UI.interactiveExplorerShell}>
      {config?.description && <p className="text-sm leading-6 text-slate-600">{config.description}</p>}
      {imageUrl && (
        <div className={UI.interactiveExplorerImage}>
          <img className="block h-auto w-full" src={imageUrl} alt={config?.image_alt || config?.title || 'Interactive learning diagram'} loading="lazy" />
          <svg className="ab-symbol-explorer-markers absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" role="group" aria-label="Interactive diagram markers">
            {symbols.map((symbol, index) => {
              const x = Number(symbol.x);
              const y = Number(symbol.y);
              if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 100 || y < 0 || y > 100) return null;
              const id = String(symbol.id || symbol.label);
              const selected = String(activeId) === id;
              return (
                <g
                  key={id}
                  className={`ab-symbol-explorer-marker ${selected ? 'is-selected' : ''}`}
                  transform={`translate(${x} ${y})`}
                  role="button"
                  tabIndex="0"
                  aria-label={`Explore ${symbol.label}`}
                  aria-pressed={selected}
                  onClick={() => setActiveId(id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setActiveId(id);
                    }
                  }}
                >
                  <circle className="ab-symbol-explorer-marker__circle" r="4.2" />
                  <text className="ab-symbol-explorer-marker__label" textAnchor="middle" dominantBaseline="central">{index + 1}</text>
                </g>
              );
            })}
          </svg>
        </div>
      )}
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <div className="grid content-start gap-2" role="group" aria-label="Explore diagram labels">
          {symbols.map((symbol, index) => {
            const id = String(symbol.id || symbol.label);
            const selected = String(activeId) === id;
            return (
              <button type="button" key={id} className={`${UI.interactiveExplorerOption} ${selected ? UI.interactiveExplorerOptionActive : UI.interactiveExplorerOptionInactive}`} onClick={() => setActiveId(id)} aria-pressed={selected}>
                <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold ${selected ? 'bg-primary-700 text-white' : 'bg-slate-100 text-slate-600'}`}>{index + 1}</span>
                <span className="min-w-0 flex-1">{symbol.label}</span>
                {selected && <Icon name="check" className="h-4 w-4 shrink-0 text-primary-700" />}
              </button>
            );
          })}
        </div>
        {active && (
          <article className={UI.interactiveExplorerActive} aria-live="polite">
            <h4 className="mt-2 text-lg font-bold leading-7 text-primary-950">{active.label}</h4>
            <p className="mt-2 text-sm leading-6 text-slate-700">{active.description || 'A detailed explanation for this structure will be provided in the lesson content.'}</p>
            {active.image_url && safeMediaUrl(active.image_url) && <img className="mt-4 max-h-64 w-full rounded-xl border border-slate-200 bg-white object-contain" src={safeMediaUrl(active.image_url)} alt={active.image_alt || active.label} loading="lazy" />}
          </article>
        )}
      </div>
    </div>
  );
}