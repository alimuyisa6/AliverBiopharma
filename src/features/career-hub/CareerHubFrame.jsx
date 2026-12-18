import { Link, useLocation } from 'react-router-dom';

const NAVIGATION = {
  candidate: [
    { to: '/career-hub/candidate/profile', label: 'Professional profile' },
    { to: '/career-hub/candidate/portfolio', label: 'Qualifications and experience' },
    { to: '/career-hub/candidate/opportunities', label: 'Find opportunities' },
    { to: '/career-hub/candidate/matches', label: 'Your matches' },
    { to: '/career-hub/candidate/introductions', label: 'Introductions' }
  ],
  employer: [
    { to: '/career-hub/employer', label: 'Organisation profile' },
    { to: '/career-hub/employer/opportunities/new', label: 'Post a vacancy' },
    { to: '/career-hub/employer/introductions', label: 'Introductions' }
  ],
  admin: [
    { to: '/career-hub/admin', label: 'Overview' }
  ]
};

export default function CareerHubFrame({ title, description, audience = 'candidate', children }) {
  const location = useLocation();
  const links = NAVIGATION[audience] || [];

  return (
    <main className="career-hub">
      <header className="career-hub-page-header mb-7 border-b border-slate-200 pb-6">
        <h1 className="text-3xl font-extrabold tracking-tight text-primary-950 sm:text-4xl">{title}</h1>
        {description && <p className="mt-3 max-w-3xl text-sm leading-7 text-slate-600 sm:text-base">{description}</p>}
      </header>
      {links.length > 0 && (
        <nav className="career-hub-navigation mb-7 flex flex-wrap gap-x-6 gap-y-3 border-b border-slate-200 pb-4" aria-label="Career Hub navigation">
          {links.map(link => {
            const active = location.pathname === link.to || (link.to !== '/career-hub/employer' && location.pathname.startsWith(link.to));
            return (
              <Link
                key={link.to}
                to={link.to}
                className={`border-b-2 pb-2 text-sm font-bold no-underline transition-colors ${active ? 'border-primary-700 text-primary-900' : 'border-transparent text-slate-500 hover:border-primary-300 hover:text-primary-800'}`}
                aria-current={active ? 'page' : undefined}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
      )}
      {children}
    </main>
  );
}
