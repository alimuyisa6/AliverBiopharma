import { useCallback, useEffect, useState } from 'react';
import CareerHubFrame from './CareerHubFrame';
import { getCareerHubCandidateIntroductions, respondCareerHubIntroduction, withdrawCareerHubIntroduction } from '../../api/client';

export default function CareerHubCandidateIntroductions() {
  const [introductions, setIntroductions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    const result = await getCareerHubCandidateIntroductions();
    setIntroductions(result?.introductions || []);
  }, []);

  useEffect(() => {
    let active = true;
    getCareerHubCandidateIntroductions()
      .then(result => { if (active) setIntroductions(result?.introductions || []); })
      .catch(() => { if (active) setError('Introduction requests are temporarily unavailable.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function respond(requestId, granted) {
    setWorking(requestId);
    setError('');
    setMessage('');
    try {
      await respondCareerHubIntroduction(requestId, granted);
      await load();
      setMessage(granted ? 'You approved this professional introduction.' : 'You declined this introduction request.');
    } catch (actionError) {
      setError(actionError?.message || 'Your response could not be recorded.');
    } finally {
      setWorking('');
    }
  }

  async function withdraw(requestId) {
    setWorking(requestId);
    setError('');
    setMessage('');
    try {
      await withdrawCareerHubIntroduction(requestId);
      await load();
      setMessage('Your introduction consent has been withdrawn.');
    } catch (actionError) {
      setError(actionError?.message || 'Your consent could not be withdrawn.');
    } finally {
      setWorking('');
    }
  }

  return (
    <CareerHubFrame title="Introduction requests" description="An organization may ask to meet you about a role. Your details are not shared unless you choose to accept that particular request.">
      {loading && <p className="text-sm text-slate-500">Loading introduction requests…</p>}
      {error && <p className="mb-4 text-sm font-semibold text-red-700" role="alert">{error}</p>}
      {message && <p className="mb-4 text-sm font-semibold text-emerald-700" role="status">{message}</p>}
      {!loading && introductions.length === 0 && <p className="border-l-4 border-primary-600 bg-primary-50 px-5 py-4 text-sm leading-6 text-slate-700">There are no introduction requests at the moment.</p>}
      <div className="divide-y divide-slate-200">
        {introductions.map(item => (
          <article key={item.request_id} className="career-hub-record-card py-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-primary-700">{item.employer_name}</p>
                <h2 className="mt-1 text-lg font-extrabold text-primary-950">{item.opportunity_title}</h2>
              </div>
              <span className={`career-hub-status-badge status-${item.status} rounded-full bg-slate-100 px-3 py-1 text-xs font-bold capitalize text-slate-700`}>{item.status.replaceAll('_', ' ')}</span>
            </div>
            {item.employer_message && <p className="mt-3 text-sm leading-6 text-slate-700">{item.employer_message}</p>}
            {item.status === 'awaiting_candidate_consent' && (
              <div className="mt-4 flex flex-wrap gap-3">
                <button type="button" disabled={working === item.request_id} onClick={() => respond(item.request_id, true)} className="career-hub-action-success rounded-xl bg-primary-800 px-4 py-3 text-sm font-bold text-white hover:bg-primary-900 disabled:opacity-50">Approve introduction</button>
                <button type="button" disabled={working === item.request_id} onClick={() => respond(item.request_id, false)} className="career-hub-action-danger rounded-xl border border-slate-300 px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Decline</button>
              </div>
            )}
            {item.status === 'approved' && (
              <button type="button" disabled={working === item.request_id} onClick={() => withdraw(item.request_id)} className="career-hub-action-danger mt-4 rounded-xl border border-red-300 px-4 py-3 text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-50">Withdraw introduction consent</button>
            )}
            <p className="mt-3 text-xs text-slate-500">Requested {new Date(item.requested_at).toLocaleDateString()}</p>
          </article>
        ))}
      </div>
    </CareerHubFrame>
  );
}
