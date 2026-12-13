 import { lazy, Suspense, useState, useEffect, useLayoutEffect, useRef } from 'react';
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import Icon from '../Icon/Icon';
import { useLayout } from '../../contexts/LayoutContext';
import { useI18n } from '../../contexts/I18nContext';
import { signout } from '../../api/client';
const SearchOverlay = lazy(() => import('../SearchOverlay/SearchOverlay'));
const AdminLauncher = lazy(() => import('../AdminLauncher'));
const NetworkStatus = lazy(() => import('../NetworkStatus/NetworkStatus'));
const NotificationCenter = lazy(() => import('../NotificationCenter/NotificationCenter'));
const ClassSwitcher = lazy(() => import('../ClassSwitcher/ClassSwitcher'));

const SCROLL_STORAGE_KEY = 'scroll-positions';

function loadScrollMap() { try { return new Map(JSON.parse(sessionStorage.getItem(SCROLL_STORAGE_KEY) || '[]')); } catch { return new Map(); } }
function persistScrollMap(map) { try { sessionStorage.setItem(SCROLL_STORAGE_KEY, JSON.stringify([...map.entries()])); } catch {} }

const NAV_ICON_BASE = '/images/icons/navigation/';

function NavigationImage({ name, size = '2rem', className = '' }) {
  const sizeClass = ({ '1rem': 'ab-nav-image--1', '1.2rem': 'ab-nav-image--1-2', '1.5rem': 'ab-nav-image--1-5', '2rem': 'ab-nav-image--2' })[size] || 'ab-nav-image--2';
  return <img src={`${NAV_ICON_BASE}nav-${name}.svg`} alt="" aria-hidden="true" draggable="false" className={`ab-nav-image ${sizeClass} ${className}`} />;
}

function MenuGlyph({ isOpen }) {
  return <NavigationImage name={isOpen ? 'close' : 'menu'} size="1.25rem" />;
}

function SearchGlyph() {
  return (
    <svg className="h-5 w-5 fill-none stroke-current stroke-[1.8]" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="10.8" cy="10.8" r="5.8" />
      <path d="m15.2 15.2 4.4 4.4" />
    </svg>
  );
}

function ThemeGlyph({ isDark }) {
  return isDark ? (
    <svg className="h-5 w-5 fill-none stroke-current stroke-[1.8]" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M20 15.4A8.2 8.2 0 0 1 8.6 4a8.2 8.2 0 1 0 11.4 11.4Z" />
    </svg>
  ) : (
    <svg className="h-5 w-5 fill-none stroke-current stroke-[1.8]" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="3.5" />
      <path d="M12 2.5v2M12 19.5v2M21.5 12h-2M4.5 12h-2M18.72 5.28l-1.42 1.42M6.7 17.3l-1.42 1.42M18.72 18.72l-1.42-1.42M6.7 6.7 5.28 5.28" />
    </svg>
  );
}

function AccountMenuIcon({ name, size = '2rem' }) {
  return <NavigationImage name={name} size={size} />;
}


export default function Layout({ children }) {
  const [mobileOpen, setMobileOpen] = useState(false), [searchOpen, setSearchOpen] = useState(false), [scrolled, setScrolled] = useState(false), [signingOut, setSigningOut] = useState(false);
  const location = useLocation(), navigate = useNavigate(), navigationType = useNavigationType();
  const { logo, siteName, footer, theme, toggleTheme, isAuthenticated, refreshUser, uiMap } = useLayout();
  const { t } = useI18n();
  const isAuthRoute = location.pathname === '/login' || location.pathname === '/register';
  const hideHeader = isAuthRoute;
  const scrollPositions = useRef(loadScrollMap()), persistTimeout = useRef(null), scrollFrame = useRef(null), routeKey = location.key || 'default';
  useEffect(() => { if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual'; }, []);
  useEffect(() => { const handler = () => { if (scrollFrame.current !== null) return; scrollFrame.current = requestAnimationFrame(() => { scrollFrame.current = null; const scrollY = window.scrollY; setScrolled(scrollY > 10); scrollPositions.current.set(routeKey, scrollY); clearTimeout(persistTimeout.current); persistTimeout.current = setTimeout(() => persistScrollMap(scrollPositions.current), 200); }); }; window.addEventListener('scroll', handler, { passive: true }); return () => { window.removeEventListener('scroll', handler); if (scrollFrame.current !== null) { cancelAnimationFrame(scrollFrame.current); scrollFrame.current = null; } clearTimeout(persistTimeout.current); }; }, [routeKey]);
  useLayoutEffect(() => {
    let raf;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // Preserve the outgoing page's scroll position until its exit animation
    // completes and AppRoutes has mounted the destination route.
    const timer = window.setTimeout(() => {
      raf = requestAnimationFrame(() => {
        const top = navigationType === 'POP' && scrollPositions.current.has(routeKey)
          ? scrollPositions.current.get(routeKey)
          : 0;
        window.scrollTo({ left: 0, top, behavior: 'instant' });
      });
    }, reducedMotion ? 0 : 285);
    return () => {
      window.clearTimeout(timer);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [routeKey, navigationType]);
  useEffect(() => { setMobileOpen(false); setSearchOpen(false); }, [location.pathname]);
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const closeOnEscape = (event) => { if (event.key === 'Escape') setMobileOpen(false); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [mobileOpen]);

  const handleSignout = async () => { setSigningOut(true); try { await signout(); await refreshUser(); navigate('/'); } catch { navigate('/'); } finally { setSigningOut(false); } };
  const loginButton = uiMap.login_button || { label: 'Sign In', variant: 'outline', color: 'primary' }, signupButton = uiMap.signup_button || { label: 'Sign Up', variant: 'solid', color: 'primary' }, isDarkTheme = theme === 'dark';
  const menuLinks = isAuthenticated
    ? [
        { href: '/', label: 'Home', icon: 'home' },
        { href: '/dashboard', label: t('common.dashboard'), icon: 'dashboard' },
        { href: '/profile', label: t('common.profile'), icon: 'profile' },
      ]
    : [
        { href: '/', label: 'Home', icon: 'home' },
        { href: '/login', label: loginButton.label, icon: 'signin' },
        { href: '/register', label: signupButton.label, icon: 'register' },
      ];
  return <div className="min-h-screen flex flex-col bg-slate-50 text-slate-800 dark:bg-slate-950 dark:text-slate-100">
    <Suspense fallback={null}><NetworkStatus /></Suspense>
    {!hideHeader && <header className={`sticky top-0 z-40 w-full border-b border-primary-800 bg-gradient-to-r from-primary-900 via-primary-700 to-secondary-500 text-white transition-shadow ${scrolled ? 'shadow-lg shadow-primary-950/20' : ''}`}><div className="mx-auto flex min-h-[68px] w-full max-w-7xl min-w-0 items-center gap-2 px-3 sm:min-h-[76px] sm:gap-4 sm:px-6 lg:gap-6">
      <Link to="/" className="flex min-w-0 max-w-[min(42vw,13rem)] shrink-0 items-center gap-2 overflow-hidden text-base font-extrabold tracking-tight text-white no-underline sm:max-w-[14rem] sm:text-lg">{logo ? <img src={logo} alt="" aria-hidden="true" className="block h-9 max-h-9 w-auto max-w-full shrink object-contain sm:h-11 sm:max-h-11" /> : <span className="truncate">{siteName}</span>}</Link>
      <div className="ml-auto flex min-w-0 shrink-0 items-center justify-end gap-1.5 sm:gap-2">
        {isAuthenticated && <div className="hidden min-w-0 max-w-[12rem] shrink min-[769px]:block"><Suspense fallback={null}><ClassSwitcher /></Suspense></div>}
        <button className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-0 bg-transparent text-white shadow-none transition-colors hover:bg-transparent hover:text-secondary-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:h-10 sm:w-10" onClick={() => setSearchOpen(true)} aria-label={t('common.search')} type="button"><SearchGlyph /></button>
        <span className="inline-flex shrink-0"><Suspense fallback={null}><NotificationCenter /></Suspense></span>
        <button type="button" onClick={toggleTheme} aria-label={t('common.toggleTheme')} title={t('common.toggleTheme')} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-0 bg-transparent text-white shadow-none transition-colors hover:bg-transparent hover:text-secondary-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:h-11 sm:w-11"><ThemeGlyph isDark={isDarkTheme} /></button>
        <button className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-0 bg-transparent text-white shadow-none transition-colors hover:bg-transparent hover:text-secondary-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white" onClick={() => setMobileOpen((prev) => !prev)} aria-label={mobileOpen ? t('common.closeMenu') : t('common.menu')} aria-expanded={mobileOpen} type="button"><MenuGlyph isOpen={mobileOpen} /></button>
      </div>
    </div></header>}
    {!hideHeader && <Suspense fallback={null}>{searchOpen && <SearchOverlay open={searchOpen} onClose={() => setSearchOpen(false)} />}</Suspense>}<Suspense fallback={null}><AdminLauncher /></Suspense>
    {!hideHeader && <>
      <button className={`fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-[2px] transition-opacity duration-300 ${mobileOpen ? "visible opacity-100" : "invisible opacity-0"}`} onClick={() => setMobileOpen(false)} aria-label={t('common.closeMenu')} tabIndex={mobileOpen ? 0 : -1} type="button" />
      <section
        className={`fixed left-1/2 top-[76px] z-50 w-[min(92vw,380px)] max-w-[calc(100vw-2rem)] -translate-x-1/2 origin-top rounded-3xl border border-blue-100 bg-white/95 p-4 shadow-[0_24px_70px_-24px_rgba(21,48,75,0.42)] backdrop-blur-xl transition-[opacity,transform,visibility] duration-300 ease-out sm:top-[88px] sm:p-7 ${mobileOpen ? "visible translate-y-0 scale-y-100 opacity-100" : "invisible -translate-y-2 scale-y-75 opacity-0"}`}
        aria-hidden={!mobileOpen}
        aria-label={t('common.menu')}
      >
        <div className="mb-3 flex items-center justify-end">
          <button type="button" onClick={() => setMobileOpen(false)} aria-label={t('common.closeMenu')} className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-primary-800 transition hover:border-primary-300 hover:bg-primary-50" tabIndex={mobileOpen ? 0 : -1}>
            <NavigationImage name="close" size="1.2rem" />
          </button>
        </div>
        <nav className="flex flex-col gap-1" aria-label={t('common.menu')}>
          {menuLinks.map((link) => {
            const active = location.pathname === link.href || location.pathname.startsWith(`${link.href}/`);
            return <Link key={link.href} to={link.href} onClick={() => setMobileOpen(false)} tabIndex={mobileOpen ? 0 : -1}
              className={`group flex min-h-20 w-full items-center gap-5 rounded-xl border-0 px-4 py-4 text-left no-underline transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 ${active ? 'bg-primary-50 font-bold text-primary-950' : 'bg-transparent text-primary-900 hover:bg-blue-50/70'}`}>
              <span className="flex h-12 w-12 shrink-0 items-center justify-center">
                <AccountMenuIcon name={link.icon} size="2rem" />
              </span>
              <span className="flex min-w-0 flex-1 items-center text-base font-bold sm:text-lg">
                {link.label}
              </span>
            </Link>;
          })}
          {isAuthenticated && <button className="mt-1 flex min-h-12 items-center gap-4 rounded-xl border-0 bg-transparent px-3 py-3 text-left text-sm font-bold text-red-700 transition hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500" onClick={handleSignout} disabled={signingOut} type="button" tabIndex={mobileOpen ? 0 : -1}>
            <AccountMenuIcon name="signout" size="1.2rem" />
            {signingOut ? t('common.signingOut') : t('common.signOut')}
          </button>}
        </nav>
      </section>
    </>}
    <main id="main-content" tabIndex="-1" className={`min-h-[60vh] flex-1 ${location.pathname.startsWith('/profile') ? 'bg-primary-50/30' : ''}`}>{children}</main>
    {!isAuthRoute && <footer className="relative isolate mt-0 overflow-hidden bg-gradient-to-l from-primary-900 via-primary-700 to-primary-500 text-white">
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
      <div className="max-w-sm"><div className="flex flex-wrap items-center gap-x-5 gap-y-4"><Link to="/" className="inline-flex min-w-0 max-w-full shrink-0 items-center gap-3 text-xl font-extrabold tracking-tight text-white no-underline">{logo ? <img src={logo} alt="" aria-hidden="true" className="block h-10 max-h-10 w-auto max-w-[12rem] object-contain brightness-0 invert sm:h-12 sm:max-h-12" /> : siteName}</Link><div className="flex items-center gap-3" aria-label="Proudly Uganda-based platform"><span className="text-5xl leading-none sm:text-6xl" role="img" aria-label="Uganda flag">🇺🇬</span><span className="font-serif text-lg font-bold italic leading-tight tracking-wide text-white sm:text-xl">Proudly<br />Uganda-based platform</span></div></div><p className="mt-5 max-w-xs text-sm leading-7 text-blue-100">{t('common.footerTagline')}</p>{footer.social_links && Object.entries(footer.social_links).some(([, url]) => typeof url === 'string' && url.trim()) && <div className="mt-8 flex flex-wrap items-center gap-4 sm:gap-5" aria-label="Follow Aliver Biopharma">{Object.entries(footer.social_links).filter(([, url]) => typeof url === 'string' && url.trim()).map(([platform, url]) => { const key = platform.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(url|link|com|official|profile)$/, ''); const social = ({ facebook: { icon: 'facebookBrand', color: 'text-[#1877F2]' }, instagram: { icon: 'instagramBrand', color: 'text-[#E4405F]' }, linkedin: { icon: 'linkedinBrand', color: 'text-[#0A66C2]' }, youtube: { icon: 'youtubeBrand', color: 'text-[#FF0033]' }, whatsapp: { icon: 'whatsappBrand', color: 'text-[#25D366]' }, x: { icon: 'xBrand', color: 'text-[#111111]' }, twitter: { icon: 'xBrand', color: 'text-[#111111]' }, website: { icon: 'websiteBrand', color: 'text-[#0292D3]' }, email: { icon: 'emailBrand', color: 'text-[#00B2FF]' } })[key] || { icon: 'websiteBrand', color: 'text-[#0292D3]' }; const label = platform.charAt(0).toUpperCase() + platform.slice(1); return <a key={platform} href={url} target="_blank" rel="noopener noreferrer" className="group inline-flex h-14 w-14 items-center justify-center rounded-full border border-white/80 bg-white shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white sm:h-16 sm:w-16" data-platform={key} aria-label={label} title={label}><Icon name={social.icon} size="2rem" className={`h-8 w-8 shrink-0 ${social.color} transition-transform duration-200 group-hover:scale-110 sm:h-9 sm:w-9`} /></a>; })}</div>}</div>
      <div className="grid gap-10 sm:grid-cols-2">
        <div className="grid content-start gap-8 sm:grid-cols-2">
          {footer.community_links?.length > 0 && <section><h4 className="mb-5 text-sm font-bold uppercase tracking-wider text-white">{t('common.community')}</h4><div className="grid content-start gap-3">{footer.community_links.map((item, index) => <Link key={index} to={item.path} className="w-fit text-sm text-blue-100 no-underline transition-colors hover:text-white hover:underline">{item.label}</Link>)}</div></section>}
        </div>
        <div className="grid content-start gap-8 sm:grid-cols-2">
          {footer.quick_links?.length > 0 && <section><h4 className="mb-5 text-sm font-bold uppercase tracking-wider text-white">{t('common.quickLinks')}</h4><div className="grid content-start gap-3">{footer.quick_links.map((item, index) => <Link key={index} to={item.path} className="w-fit text-sm text-blue-100 no-underline transition-colors hover:text-white hover:underline">{item.label}</Link>)}</div></section>}
          {footer.resource_links?.length > 0 && <section><h4 className="mb-5 text-sm font-bold uppercase tracking-wider text-white">{t('common.resources')}</h4><div className="grid content-start gap-3">{footer.resource_links.map((item, index) => <Link key={index} to={item.path} className="w-fit text-sm text-blue-100 no-underline transition-colors hover:text-white hover:underline">{item.label}</Link>)}</div></section>}
        </div>
      </div>
    </div><div className="relative mx-auto flex w-full max-w-7xl flex-col gap-4 border-t border-white/15 px-5 py-6 text-sm text-blue-100 sm:px-8 md:flex-row md:items-center md:justify-between"><div className="flex flex-col gap-1"><p className="m-0">&copy; {new Date().getFullYear()} AliverBiopharm. All rights reserved.</p></div><nav className="flex flex-wrap gap-x-6 gap-y-2" aria-label="Legal and company links"><Link to="/privacy" className="text-blue-100 no-underline hover:text-white hover:underline">{t('common.privacy')}</Link><Link to="/terms" className="text-blue-100 no-underline hover:text-white hover:underline">{t('common.terms')}</Link><Link to="/about" className="text-blue-100 no-underline hover:text-white hover:underline">{t('common.about')}</Link><a href="https://storyset.com/online" target="_blank" rel="noopener noreferrer" className="text-blue-100 no-underline hover:text-white hover:underline">Online illustrations by Storyset</a></nav></div></footer>}
  </div>;
}