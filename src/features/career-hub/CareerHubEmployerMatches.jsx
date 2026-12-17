import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import CareerHubFrame from './CareerHubFrame';
import { getCareerHubEmployerMatches, getCareerHubEmployerWorkspace, requestCareerHubIntroduction } from '../../api/client';

export default function CareerHubEmployerMatches() {
  const { opportunityId } = useParams();
  const [workspace, setWorkspace] = useState({ employers: [], opportunities: [] });
  const [matches, setMatches] = useState([]);
  const [selectedEmployer, setSelectedEmployer] = useState('');
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    getCareerHubEmployerWorkspace().then(data => {
      if (!active) return;
      setWorkspace(data || { employers: [], opportunities: [] });
      const opportunity = (data?.opportunities || []).find(item => item.id === opportunityId);
      setSelectedEmployer(opportunity?.employer_id || '');
    }).catch(() => { if (active) setError('Employer opportunities could not be loaded.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [opportunityId]);

  useEffect(() => {
    if (!selectedEmployer || !opportunityId) return;
    let active = true;
    getCareerHubEmployerMatches(selectedEmployer, opportunityId)
      .then(data => { if (active) setMatches(data?.matches || []); })
      .catch(() => { if (active) setError('Compatible candidate information is unavailable.'); });
    return () => { active = false; };
  }, [selectedEmployer, opportunityId]);

  async function requestIntroduction(match) {
    setWorking(match.match_id);
    setError('');
    setMessage('');
    try {
      await requestCareerHubIntroduction(match.match_id);
      setMatches(current => current.map(item => item.match_id === match.match_id ? { ...item, introduction_status: 'awaiting_candidate_consent' } : item));
      setMessage('Introduction request sent. Candidate details remain private until consent is granted.');
    } catch (actionError) {
      setError(actionError?.message || 'The introduction request could not be sent.');
    } finally {
      setWorking('');
    }
  }

  const opportunity = workspace.opportunities.find(item => item.id === opportunityId);

  return (
    <CareerHubFrame audience="employer" title="Compatible professionals" description="You can review relevant professional backgrounds without seeing candidates' identities or private documents. Those details are shared only after a candidate agrees to an introduction.">
      {loading && <p className="text-sm text-slate-500">Loading opportunity…</p>}
      {opportunity && <p className="mb-5 text-sm font-bold text-primary-800">{opportunity.title}</p>}
      {error && <p className="mb-4 text-sm font-semibold text-red-700" role="alert">{error}</p>}
      {message && <p className="mb-4 text-sm font-semibold text-emerald-700" role="status">{message}</p>}
      {!loading && !opportunity && <p className="text-sm text-slate-600">This opportunity is not available in your organization workspace.</p>}
      {matches.length === 0 && opportunity && <p className="border-l-4 border-primary-600 bg-primary-50 px-5 py-4 text-sm leading-6 text-slate-700">No compatible, discoverable professionals are available for this opportunity at present.</p>}
      <div className="divide-y divide-slate-200">
        {matches.map(match => (
          <article key={match.match_id} className="career-hub-record-card py-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-primary-950">{match.candidate?.professional_title || 'Scientific professional'}</h2>
                <p className="mt-1 text-sm text-slate-500">{[match.candidate?.region, match.candidate?.country_code].filter(Boolean).join(', ')}</p>
              </div>
              <div className="text-right">
                <p className="text-xl font-extrabold text-primary-800">{Math.round(match.match_score)}%</p>
                <p className="text-xs font-bold capitalize text-slate-600">{match.compatibility_status}</p>
              </div>
            </div>
            {match.candidate?.professional_summary && <p className="mt-3 text-sm leading-6 text-slate-700">{match.candidate.professional_summary}</p>}
            <div className="mt-4 flex flex-wrap gap-5 text-xs text-slate-500">
              <span>{match.candidate?.years_experience ?? 0} years of experience</span>
              <span>{match.candidate?.verified_qualification_count ?? 0} verified qualifications</span>
              <span>{match.candidate?.verified_credential_count ?? 0} verified credentials</span>
            </div>
            {match.introduction_status === 'approved' ? (
              <p className="mt-4 text-xs font-bold text-emerald-700">Introduction approved. View the introduction workspace.</p>
            ) : match.introduction_status === 'awaiting_candidate_consent' ? (
              <p className="mt-4 text-xs font-bold text-amber-700">Awaiting candidate consent.</p>
            ) : (
              <button type="button" disabled={working === match.match_id} onClick={() => requestIntroduction(match)} className="career-hub-action-primary mt-4 rounded-xl border border-primary-700 px-4 py-2.5 text-xs font-bold text-primary-900 hover:bg-primary-50 disabled:opacity-50">
                {working === match.match_id ? 'Sending…' : 'Request introduction'}
              </button>
            )}
          </article>
        ))}
      </div>
    </CareerHubFrame>
  );
}
