 import { lazy, Suspense, useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Icon from '../Icon/Icon';
import { useLayout } from '../../contexts/LayoutContext';
import { useI18n } from '../../contexts/I18nContext';
import { signout } from '../../api/client';
import UpgradeBanner from '../ui/upgrade-banner';
const SearchOverlay = lazy(() => import('../SearchOverlay/SearchOverlay'));
const AdminLauncher = lazy(() => import('../AdminLauncher'));
const NetworkStatus = lazy(() => import('../NetworkStatus/NetworkStatus'));
const NotificationCenter = lazy(() => import('../NotificationCenter/NotificationCenter'));
const ClassSwitcher = lazy(() => import('../ClassSwitcher/ClassSwitcher'));

function MenuGlyph({ isOpen }) {
  return <Icon name={isOpen ? 'close' : 'menu'} size="lg" className="shrink-0" />;
}

function SearchGlyph() {
  return <Icon name="search" size="lg" className="shrink-0" />;
}

function ThemeGlyph({ isDark }) {
  return <Icon name={isDark ? 'moon' : 'sun'} size="lg" className="shrink-0" />;
}

function AccountMenuIcon({ name, size = '2rem' }) {
  return <Icon name={name} size={size === '1.2rem' ? 'md' : 'xl'} className="shrink-0" />;
}


export default function Layout({ children }) {
  const [mobileOpen, setMobileOpen] = useState(false), [searchOpen, setSearchOpen] = useState(false), [scrolled, setScrolled] = useState(false), [signingOut, setSigningOut] = useState(false), [upgradeBannerDismissed, setUpgradeBannerDismissed] = useState(false);
  const menuPanelRef = useRef(null);
  const location = useLocation(), navigate = useNavigate();
  const { logo, siteName, footer, theme, toggleTheme, isAuthenticated, refreshUser, uiMap } = useLayout();
  const { t } = useI18n();
  const isAuthRoute = location.pathname === '/login' || location.pathname === '/register';
  const isOnboardingRoute = location.pathname.startsWith('/onboarding');
  const hideHeader = isAuthRoute || isOnboardingRoute;
  useEffect(() => {
    const handler = () => setScrolled(window.scrollY > 10);
    handler();
    window.addEventListener('scroll', handler, { passive: true });
    return () => window.removeEventListener('scroll', handler);
  }, []);
  useEffect(() => { setMobileOpen(false); setSearchOpen(false); }, [location.pathname]);
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    const panel = menuPanelRef.current;
    const getFocusable = () => panel ? panel.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])') : [];
    document.body.style.overflow = 'hidden';
    getFocusable()[0]?.focus();
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); setMobileOpen(false); return; }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(getFocusable()).filter((element) => element.getClientRects().length > 0);
      if (!focusable.length) { event.preventDefault(); panel?.focus(); return; }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || !panel?.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !panel?.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, [mobileOpen]);

  const handleSignout = async () => { setSigningOut(true); try { await signout(); await refreshUser(); navigate('/'); } catch { navigate('/'); } finally { setSigningOut(false); } };
  const loginButton = uiMap.login_button || { label: 'Sign In', variant: 'outline', color: 'primary' }, signupButton = uiMap.signup_button || { label: 'Sign Up', variant: 'solid', color: 'primary' }, isDarkTheme = theme === 'dark';
  const menuLinks = [
    { href: '/', label: t('common.home'), icon: 'home' },
    ...(isAuthenticated
      ? [
          { href: '/profile', label: t('common.profile'), icon: 'user' },
          { href: '/dashboard', label: t('common.dashboard'), icon: 'grid' },
        ]
      : [
          { href: '/login', label: loginButton.label, icon: 'key' },
          { href: '/register', label: signupButton.label, icon: 'userPen' },
        ]),
  ];
  const footerSeenPaths = new Set(['/privacy', '/terms', '/about']);
  const footerLinkGroups = [
    { key: 'community', label: t('common.community'), links: footer.community_links || [] },
    { key: 'quick', label: t('common.quickLinks'), links: [...(footer.quick_links || []), { label: 'Career Hub', path: '/career-hub' }, { label: 'Advertising', path: '/advertise' }, { label: 'Live Room', path: '/classroom' }, { label: 'Tutor Marketplace', path: '/tutors' }] },
    { key: 'resources', label: t('common.resources'), links: footer.resource_links || [] },
  ].map((group) => ({
    ...group,
    links: group.links.filter((item) => {
      const path = String(item?.path || '').trim();
      if (!path || path === '/' || path.replace(/\/$/, '') === '' || /^home$/i.test(String(item?.label || '').trim()) || footerSeenPaths.has(path)) return false;
      footerSeenPaths.add(path);
      return true;
    }),
  }));
  return <div className="min-h-screen flex flex-col text-text">
    <Suspense fallback={null}><NetworkStatus /></Suspense>
    {!hideHeader && location.pathname === '/' && !upgradeBannerDismissed && <UpgradeBanner onClick={() => navigate('/subscriptions')} onClose={() => setUpgradeBannerDismissed(true)} />}
    {!hideHeader && <header className={`sticky top-0 z-40 w-full border-b border-primary-800 bg-primary text-white transition-shadow ${scrolled ? 'shadow-lg shadow-primary/20' : ''}`}><div className="mx-auto flex min-h-[68px] w-full max-w-7xl min-w-0 items-center gap-2 px-3 sm:min-h-[76px] sm:gap-4 sm:px-6 lg:gap-6">
      <Link to="/" className="flex min-w-0 max-w-[min(42vw,13rem)] shrink-0 items-center gap-2 overflow-hidden text-base font-extrabold tracking-tight text-white no-underline sm:max-w-[14rem] sm:text-lg">{logo ? <img src={logo} alt="" aria-hidden="true" className="block h-9 max-h-9 w-auto max-w-full shrink object-contain sm:h-11 sm:max-h-11" /> : <span className="truncate">{siteName}</span>}</Link>
      <div className="ml-auto flex min-w-0 shrink-0 items-center justify-end gap-1.5 sm:gap-2">
        {isAuthenticated && location.pathname !== '/' && <div className="hidden min-w-0 max-w-[12rem] shrink min-[769px]:block"><Suspense fallback={null}><ClassSwitcher /></Suspense></div>}
        <button type="button" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-0 bg-transparent text-white shadow-none transition-colors hover:bg-transparent hover:text-secondary-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:h-10 sm:w-10" onClick={() => setSearchOpen(true)} aria-label={t('common.search')} type="button"><SearchGlyph /></button>
        <span className="inline-flex shrink-0"><Suspense fallback={null}><NotificationCenter /></Suspense></span>
        <button type="button" onClick={toggleTheme} aria-label={t('common.toggleTheme')} title={t('common.toggleTheme')} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-0 bg-transparent text-white shadow-none transition-colors hover:bg-transparent hover:text-secondary-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:h-11 sm:w-11"><ThemeGlyph isDark={isDarkTheme} /></button>
        <button type="button" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-0 bg-transparent text-white shadow-none transition-colors hover:bg-transparent hover:text-secondary-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white" onClick={() => setMobileOpen((prev) => !prev)} aria-controls="site-mobile-menu" aria-label={mobileOpen ? t('common.closeMenu') : t('common.menu')} aria-expanded={mobileOpen} type="button"><MenuGlyph isOpen={mobileOpen} /></button>
      </div>
    </div></header>}
    {!hideHeader && <Suspense fallback={null}>{searchOpen && <SearchOverlay open={searchOpen} onClose={() => setSearchOpen(false)} />}</Suspense>}{!isOnboardingRoute && <Suspense fallback={null}><AdminLauncher /></Suspense>}
    {!hideHeader && <>
      <button type="button" className={`fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-[2px] transition-opacity duration-300 ${mobileOpen ? "visible opacity-100" : "invisible opacity-0"}`} onClick={() => setMobileOpen(false)} aria-label={t('common.closeMenu')} aria-hidden={!mobileOpen} tabIndex={mobileOpen ? 0 : -1} type="button" />
      <section
        id="site-mobile-menu"
        ref={menuPanelRef}
        role="dialog"
        aria-modal="true"
        tabIndex="-1"
        className={`fixed left-1/2 top-[76px] z-50 w-[min(92vw,380px)] max-w-[calc(100vw-2rem)] -translate-x-1/2 origin-top rounded-3xl border border-border bg-surface p-4 text-foreground shadow-xl backdrop-blur-xl transition-[opacity,transform,visibility] duration-300 ease-out sm:top-[88px] sm:p-7 ${mobileOpen ? "visible translate-y-0 scale-y-100 opacity-100" : "invisible -translate-y-2 scale-y-75 opacity-0"}`}
        aria-hidden={!mobileOpen}
        inert={mobileOpen ? undefined : ''}
        aria-label={t('common.menu')}
      >
        <div className="mb-3 flex items-center justify-end">
          <button type="button" onClick={() => setMobileOpen(false)} aria-label={t('common.closeMenu')} className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-surface text-foreground transition hover:border-primary-300 hover:bg-background" tabIndex={mobileOpen ? 0 : -1}>
            <Icon name="close" size="md" className="shrink-0" />
          </button>
        </div>
        <nav className="flex flex-col gap-1" aria-label={t('common.menu')}>
          {menuLinks.map((link) => {
            const active = location.pathname === link.href || location.pathname.startsWith(`${link.href}/`);
            return <Link key={link.href} to={link.href} onClick={() => setMobileOpen(false)} tabIndex={mobileOpen ? 0 : -1}
              className={`group flex min-h-20 w-full items-center gap-5 rounded-xl border-0 px-4 py-4 text-left no-underline transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 ${active ? 'bg-primary-50 font-bold text-primary-900' : 'bg-transparent text-foreground hover:bg-background'}`}>
              <span className="flex h-12 w-12 shrink-0 items-center justify-center">
                <AccountMenuIcon name={link.icon} size="2rem" />
              </span>
              <span className="flex min-w-0 flex-1 items-center text-base font-bold sm:text-lg">
                {link.label}
              </span>
            </Link>;
          })}
          {isAuthenticated && <button className="mt-1 flex min-h-12 items-center gap-4 rounded-xl border-0 bg-transparent px-3 py-3 text-left text-sm font-bold text-red-700 transition hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500" onClick={handleSignout} disabled={signingOut} type="button" tabIndex={mobileOpen ? 0 : -1}>
            <AccountMenuIcon name="logout" size="1.2rem" />
            {signingOut ? t('common.signingOut') : t('common.signOut')}
          </button>}
        </nav>
      </section>
    </>}
    <main id="main-content" tabIndex="-1" className={`min-h-[60vh] flex-1 ${location.pathname.startsWith('/profile') ? 'bg-primary-50/30' : ''}`}>{children}</main>
    {!isAuthRoute && !isOnboardingRoute && <footer className="relative isolate mt-0 overflow-hidden bg-gradient-to-l from-primary-900 via-primary-700 to-primary-500 text-white">
      <div className="pointer-events-none relative z-0 block h-28 overflow-hidden sm:h-32 lg:h-36" aria-label="Keep learning. Keep growing. Keep advancing.">
        <svg className="absolute inset-0 block h-full w-full" viewBox="0 0 1440 140" preserveAspectRatio="none" focusable="false" aria-hidden="true">
          <g transform="translate(0 42)">
            <path className="fill-secondary-400" d="M0 34C170 4 330 78 540 45S900 5 1090 34 1320 70 1440 30V140H0Z" />
            <path className="fill-primary-500" d="M0 57C190 25 390 94 600 67S960 28 1160 58 1350 88 1440 54V140H0Z" />
            <path className="fill-primary-900" d="M0 81C210 51 410 112 650 87S1010 50 1200 82 1370 108 1440 78V140H0Z" />
          </g>
        </svg>
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 1440 140" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id="footer-wave-message-gradient" x1="0" y1="0" x2="1440" y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#123B67" />
              <stop offset="48%" stopColor="#2877B8" />
              <stop offset="100%" stopColor="#C5A04A" />
              <animateTransform attributeName="gradientTransform" type="translate" values="-720 0;720 0;-720 0" dur="12s" repeatCount="indefinite" />
            </linearGradient>
            <path id="footer-wave-message-path" d="M0 51 C170 21 330 95 540 62 S900 22 1090 51 1320 87 1440 47" />
          </defs>
          <g>
            <animateTransform attributeName="transform" type="translate" values="0 0;0 3;0 0;0 -3;0 0" dur="6s" repeatCount="indefinite" />
            <text fill="url(#footer-wave-message-gradient)" fontFamily="inherit" fontSize="42" fontWeight="800" letterSpacing="1">
              <textPath href="#footer-wave-message-path" startOffset="35%" textAnchor="middle">
                <animate attributeName="startOffset" values="35%;65%;35%" dur="10s" repeatCount="indefinite" />
                Keep learning. Keep growing. Keep advancing.
              </textPath>
            </text>
          </g>
        </svg>
      </div>
      <div className="relative z-10 mx-auto grid w-full max-w-7xl gap-12 px-5 pb-12 pt-10 sm:px-8 sm:pt-12 lg:grid-cols-[1fr_1.5fr] lg:pt-14">
      <div className="max-w-sm"><div className="flex flex-wrap items-center gap-x-5 gap-y-4"><Link to="/" className="inline-flex min-w-0 max-w-full shrink-0 items-center gap-3 text-xl font-extrabold tracking-tight text-white no-underline">{logo ? <img src={logo} alt="" aria-hidden="true" className="block h-10 max-h-10 w-auto max-w-[12rem] object-contain brightness-0 invert sm:h-12 sm:max-h-12" /> : siteName}</Link><div className="flex items-center gap-3" aria-label="Proudly Uganda-based platform"><span className="text-5xl leading-none sm:text-6xl" role="img" aria-label="Uganda flag">🇺🇬</span><span className="font-heading text-lg font-bold italic leading-tight tracking-wide text-white sm:text-xl">Proudly<br />Uganda-based platform</span></div></div><p className="mt-5 max-w-xs text-sm leading-7 text-white/80">{t('common.footerTagline')}</p>{footer.social_links && Object.entries(footer.social_links).some(([, url]) => typeof url === 'string' && url.trim()) && <div className="mt-8 flex flex-wrap items-center gap-4 sm:gap-5" aria-label="Follow Aliver Biopharma">{Object.entries(footer.social_links).filter(([, url]) => typeof url === 'string' && url.trim()).map(([platform, url]) => { const key = platform.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(url|link|com|official|profile)$/, ''); const social = ({ facebook: { icon: 'facebookBrand', color: 'text-[#1877F2]' }, instagram: { icon: 'instagramBrand', color: 'text-[#E4405F]' }, linkedin: { icon: 'linkedinBrand', color: 'text-[#0A66C2]' }, youtube: { icon: 'youtubeBrand', color: 'text-[#FF0033]' }, whatsapp: { icon: 'whatsappBrand', color: 'text-[#25D366]' }, x: { icon: 'xBrand', color: 'text-[#111111]' }, twitter: { icon: 'xBrand', color: 'text-[#111111]' }, website: { icon: 'websiteBrand', color: 'text-primary-700' }, email: { icon: 'emailBrand', color: 'text-primary-700' } })[key] || { icon: 'websiteBrand', color: 'text-primary-700' }; const label = platform.charAt(0).toUpperCase() + platform.slice(1); return <a key={platform} href={url} target="_blank" rel="noopener noreferrer" className="group inline-flex h-14 w-14 items-center justify-center rounded-full border border-white/80 bg-white shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white sm:h-16 sm:w-16" data-platform={key} aria-label={label} title={label}><Icon name={social.icon} size="2rem" className={`h-8 w-8 shrink-0 ${social.color} transition-transform duration-200 group-hover:scale-110 sm:h-9 sm:w-9`} /></a>; })}</div>}</div>
      <div className="grid gap-10 sm:grid-cols-2">
        <div className="grid content-start gap-8 sm:grid-cols-2">
          {footerLinkGroups.map((group) => group.links.length > 0 && <section key={group.key}><h4 className="mb-5 text-sm font-bold uppercase tracking-wider text-white">{group.label}</h4><div className="grid content-start gap-3">{group.links.map((item) => <Link key={item.path} to={item.path} className="w-fit text-sm text-white/80 no-underline transition-colors hover:text-white hover:underline">{item.label}</Link>)}</div></section>)}
        </div>
        <div className="grid content-start gap-8 sm:grid-cols-2">
          <section><h4 className="mb-5 text-sm font-bold uppercase tracking-wider text-white">Company</h4><div className="grid content-start gap-3"><Link to="/about" className="w-fit text-sm text-white/80 no-underline hover:text-white hover:underline">{t('common.about')}</Link><Link to="/privacy" className="w-fit text-sm text-white/80 no-underline hover:text-white hover:underline">{t('common.privacy')}</Link><Link to="/terms" className="w-fit text-sm text-white/80 no-underline hover:text-white hover:underline">{t('common.terms')}</Link></div></section>
        </div>
      </div>
    </div><div className="relative mx-auto flex w-full max-w-7xl flex-col gap-4 border-t border-white/15 px-5 py-6 text-sm text-white/80 sm:px-8 md:flex-row md:items-center md:justify-between"><div className="flex flex-col gap-1"><p className="m-0">&copy; {new Date().getFullYear()} AliverBiopharm. All rights reserved.</p></div><nav className="flex flex-wrap gap-x-6 gap-y-2" aria-label="Legal and company links"> <a href="https://storyset.com/online" target="_blank" rel="noopener noreferrer" className="text-white/80 no-underline hover:text-white hover:underline">Online illustrations by Storyset</a></nav></div></footer>}
  </div>;
}