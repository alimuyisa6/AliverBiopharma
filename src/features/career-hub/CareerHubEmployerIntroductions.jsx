import { useEffect, useState } from 'react';
import CareerHubFrame from './CareerHubFrame';
import { getCareerHubEmployerIntroductions, getCareerHubEmployerWorkspace } from '../../api/client';

export default function CareerHubEmployerIntroductions() {
  const [employers, setEmployers] = useState([]);
  const [selectedEmployer, setSelectedEmployer] = useState('');
  const [introductions, setIntroductions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getCareerHubEmployerWorkspace().then(data => {
      if (!active) return;
      const available = data?.employers || [];
      setEmployers(available);
      setSelectedEmployer(available[0]?.id || '');
    }).catch(() => { if (active) setError('Employer organizations could not be loaded.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!selectedEmployer) return;
    let active = true;
    getCareerHubEmployerIntroductions(selectedEmployer)
      .then(data => { if (active) setIntroductions(data?.introductions || []); })
      .catch(() => { if (active) setError('Introduction information is unavailable.'); });
    return () => { active = false; };
  }, [selectedEmployer]);

  return (
    <CareerHubFrame audience="employer" title="Professional introductions" description="A candidate's identity and full professional details become available only after they agree to your introduction request.">
      {loading && <p className="text-sm text-slate-500">Loading organizations…</p>}
      {error && <p className="text-sm font-semibold text-red-700" role="alert">{error}</p>}
      {employers.length > 1 && (
        <select aria-label="Organization" value={selectedEmployer} onChange={event => setSelectedEmployer(event.target.value)} className="mb-5 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900">
          {employers.map(item => <option key={item.id} value={item.id}>{item.display_name}</option>)}
        </select>
      )}
      {introductions.length === 0 && !loading && <p className="border-l-4 border-primary-600 bg-primary-50 px-5 py-4 text-sm text-slate-700">There are no introduction requests for this organization.</p>}
      <div className="divide-y divide-slate-200">
        {introductions.map(item => (
          <article key={item.request_id} className="career-hub-record-card py-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-primary-950">{item.opportunity_title}</h2>
                <p className="mt-1 text-xs text-slate-500">Compatibility: {item.compatibility_status}</p>
              </div>
              <span className={`career-hub-status-badge status-${item.status} rounded-full bg-slate-100 px-3 py-1 text-xs font-bold capitalize text-slate-700`}>{item.status.replaceAll('_', ' ')}</span>
            </div>
            {item.candidate ? (
              <div className="career-hub-consented-candidate mt-4 border-l-4 border-emerald-600 bg-emerald-50 px-4 py-4">
                <h3 className="font-bold text-emerald-950">{item.candidate.professional_title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-700">{item.candidate.professional_summary}</p>
                <p className="mt-3 text-xs text-slate-600">{item.candidate.years_experience} years · {[item.candidate.region, item.candidate.city, item.candidate.country_code].filter(Boolean).join(', ')}</p>
                <div className="mt-4">
                  <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700">Verified qualifications</h4>
                  <ul className="mt-2 list-inside list-disc text-sm text-slate-700">
                    {(item.candidate.qualifications || []).map((qualification, index) => <li key={index}>{qualification.award_title || qualification.qualification_id} · {qualification.institution_name}</li>)}
                  </ul>
                </div>
                <p className="mt-3 text-xs text-slate-600">{item.candidate.credentials?.length || 0} verified credentials · {item.candidate.skills?.length || 0} listed skills</p>
              </div>
            ) : (
              <p className="mt-3 text-sm text-slate-600">Candidate details remain private until consent is granted.</p>
            )}
            <p className="mt-3 text-xs text-slate-500">Requested {new Date(item.requested_at).toLocaleDateString()}</p>
          </article>
        ))}
      </div>
    </CareerHubFrame>
  );
}
