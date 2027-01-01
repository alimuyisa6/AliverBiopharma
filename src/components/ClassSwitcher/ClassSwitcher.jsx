 /* components/ClassSwitcher/ClassSwitcher.jsx */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLayout } from '../../contexts/LayoutContext';
import { useToast } from '../Toast/Toast';
import Icon from '../Icon/Icon';

function SwitchGlyph() {
  return <Icon name="switch" size="sm" className="shrink-0 text-primary-700" />;
}

export default function ClassSwitcher({ className = '' }) {
  const { switchGroups, level, switchClass, switching, activeGroupId, isAuthenticated } = useLayout();
  const [open, setOpen] = useState(false);
  const toast = useToast();
  const navigate = useNavigate();

  const availableGroups = (switchGroups || []).filter((group) => group.level_id === level?.id);
  if (!isAuthenticated || !availableGroups.length) return null;

  const current = availableGroups.find((group) => group.id === activeGroupId) || availableGroups[0];
  const isPharmacy = /pharmacy/i.test(`${level?.display_name || ''} ${level?.name || ''}`);
  const heading = !isAuthenticated
    ? 'Switch your class or program'
    : isPharmacy
      ? 'Switch your program'
      : 'Switch your class';
  const label = heading;

  const handleSelect = async (groupId) => {
    if (groupId === activeGroupId) {
      setOpen(false);
      return;
    }

    try {
      await switchClass(groupId);
      setOpen(false);
      toast('Class updated. Choose a study topic to continue.', 'success');
      navigate(level?.id ? `/learning/setup?level_id=${encodeURIComponent(level.id)}` : '/learning/setup', { replace: true });
    } catch (error) {
      console.error('[CLASS_SWITCHER]', error?.message || error);
      toast('Failed to switch', 'error');
    }
  };

  const safeClassName = className.split(/\s+/).filter((name) => name !== 'home-scope-switcher').join(' ');

  return (
    <div className={`relative z-30 w-full min-w-0 max-w-full sm:w-auto sm:max-w-[15rem] ${safeClassName}`.trim()}>
      <div className="mb-2.5">
        <h2 className="text-lg font-extrabold leading-tight text-white sm:text-xl">{heading}</h2>
        <p className="mt-1 text-sm font-medium leading-5 text-primary-100">Choose where you want to study.</p>
      </div>
      <button
        type="button"
        className="flex min-h-10 w-full min-w-0 max-w-full items-center gap-2 rounded-xl border border-primary-100 bg-white px-3 py-2 text-left text-sm font-semibold leading-5 text-primary-900 shadow-sm transition hover:border-primary-300 hover:bg-primary-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-wait"
        onClick={() => setOpen((value) => !value)}
        disabled={switching}
        aria-label={open ? 'Close class switcher' : label}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <SwitchGlyph />
        <span className="min-w-0 flex-1 whitespace-normal break-words">{switching ? 'Switching…' : current?.name || 'Select'}</span>
        <Icon name="chevron-down" className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <>
          <button type="button" className="fixed inset-0 z-40 cursor-default bg-slate-950/10" onClick={() => setOpen(false)} aria-label="Close class switcher menu" />
          <div className="absolute left-0 right-0 top-[calc(100%+0.5rem)] z-50 max-h-[min(70vh,28rem)] w-full overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl sm:left-auto sm:right-0 sm:w-[min(19rem,calc(100vw-2rem))]" role="menu" aria-label={label}>
            <div className="rounded-xl bg-primary-50 p-3">
              <strong className="mt-1 block break-words text-sm text-primary-950">{level?.display_name || level?.name || 'Your learning level'}</strong>
              <span className="mt-1 block text-xs leading-5 text-slate-600">{!isAuthenticated ? 'Choose a class or programme to explore.' : isPharmacy ? 'Choose a programme within your approved curriculum level.' : 'Choose a class within your approved curriculum level.'}</span>
            </div>

            {availableGroups.map((group) => (
              <button
                key={group.id}
                type="button"
                className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm font-semibold transition hover:bg-primary-50 ${group.id === activeGroupId ? 'bg-primary-50 text-primary-900' : 'text-slate-700'}`}
                onClick={() => handleSelect(group.id)}
                role="menuitem"
                aria-current={group.id === activeGroupId ? 'true' : undefined}
              >
                <span className="min-w-0 flex-1 whitespace-normal break-words">{group.name}</span>
                {group.id === activeGroupId && <Icon name="check" className="h-4 w-4 shrink-0 text-primary-700" />}
              </button>
            ))}
            <div className="my-2 border-t border-slate-100" />
            <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-950">
              <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 text-amber-700" aria-hidden="true">
                <Icon name="security" size="sm" />
              </span>
              <span className="min-w-0"><strong className="block">Your learning pathway</strong><small className="mt-1 block text-amber-900">Your selected curriculum level stays the same when you change class or programme.</small></span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
