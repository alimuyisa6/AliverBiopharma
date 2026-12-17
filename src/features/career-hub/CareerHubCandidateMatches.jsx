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
    <CareerHubFrame title="Opportunity compatibility" description="Compatibility is calculated by the backend using eligibility requirements, professional experience, skills, work preferences, availability, and normalized compensation ranges.">
      {loading && <p className="text-sm text-slate-500">Evaluating compatible opportunities…</p>}
      {error && <p className="text-sm font-semibold text-red-700" role="alert">{error}</p>}
      {!loading && !error && matches.length === 0 && (
        <div className="border-l-4 border-primary-600 bg-primary-50 px-5 py-4">
          <h2 className="text-lg font-bold text-primary-950">No compatible opportunities yet</h2>
          <p className="mt-2 text-sm leading-6 text-slate-700">Keep your qualifications, credentials, skills, availability, and compensation expectations current. New opportunities are evaluated as they are published.</p>
        </div>
      )}
      <div className="divide-y divide-slate-200">
        {matches.map(match => (
          <article key={match.match_id} className="grid gap-3 py-6 sm:grid-cols-[1fr_auto] sm:items-start">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-primary-700">{match.employer_name}</p>
              <h2 className="mt-1 text-xl font-extrabold text-primary-950">{match.title}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">{match.summary}</p>
              <p className="mt-3 text-xs text-slate-500">{[match.region, match.country_code].filter(Boolean).join(', ')}</p>
            </div>
            <div className="min-w-40 sm:text-right">
              <p className="text-2xl font-extrabold text-primary-800">{Math.round(match.match_score)}%</p>
              <p className="mt-1 text-xs font-bold text-slate-700">{STATUS_LABELS[match.compatibility_status] || 'Compatibility assessed'}</p>
              <p className="mt-1 text-xs text-slate-500">Salary: {STATUS_LABELS[match.salary_match_status] || match.salary_match_status}</p>
            </div>
          </article>
        ))}
      </div>
    </CareerHubFrame>
  );
}
