import { useEffect, useState } from 'react';
import CareerHubFrame from './CareerHubFrame';
import { getCareerHubCandidateMatches } from '../../api/client';

const STATUS_LABELS = {
  strong: 'Strong compatibility',
  partial: 'Partial compatibility',
  negotiable: 'Negotiable compensation',
  no_salary_match: 'No compensation match'
};

export default function CareerHubCandidateMatches() {
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getCareerHubCandidateMatches()
      .then(result => { if (active) setMatches(result?.matches || []); })
      .catch(() => { if (active) setError('Compatibility results are temporarily unavailable.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return (
    <CareerHubFrame title="Your matches" description="See jobs that fit your qualifications, experience and preferences.">
      {loading && <p className="text-sm text-muted" role="status">Checking your matches…</p>}
      {error && <p className="text-sm font-semibold text-red-700" role="alert">{error}</p>}
      {!loading && !error && matches.length === 0 && (
        <div className="border-l-4 border-primary-600 bg-primary-50 px-5 py-4">
          <h2 className="text-lg font-bold text-primary-950">No suitable jobs yet</h2>
          <p className="mt-2 text-sm leading-6 text-foreground">Keep your profile up to date. We'll check it against new jobs as they appear.</p>
        </div>
      )}
      <div className="divide-y divide-slate-200" aria-busy={loading}>
        {matches.map(match => (
          <article key={match.match_id} className="career-hub-record-card grid gap-3 py-6 sm:grid-cols-[1fr_auto] sm:items-start">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-primary-700">{match.employer_name}</p>
              <h2 className="mt-1 text-xl font-extrabold text-primary-950">{match.title}</h2>
              <p className="mt-2 text-sm leading-6 text-muted">{match.summary}</p>
              <p className="mt-3 text-xs text-muted">{[match.region, match.country_code].filter(Boolean).join(', ')}</p>
            </div>
            <div className="min-w-40 sm:text-right">
              <p className="career-hub-match-score text-2xl font-extrabold text-primary-800" aria-label={`Match score ${Math.round(Number(match.match_score) || 0)} percent`}>{Math.round(Number(match.match_score) || 0)}%</p>
              <p className="mt-1 text-xs font-bold text-foreground">{STATUS_LABELS[match.compatibility_status] || 'Match checked'}</p>
              <p className="mt-1 text-xs text-muted">Pay: {STATUS_LABELS[match.salary_match_status] || match.salary_match_status}</p>
            </div>
          </article>
        ))}
      </div>
    </CareerHubFrame>
  );
}
