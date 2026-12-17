import { useCallback, useEffect, useState } from 'react';
import CareerHubFrame from './CareerHubFrame';
import {
  activateCareerHubAdminPolicy,
  activateCareerHubCompensationPolicy,
  activateCareerHubExchangeRate,
  activateCareerHubFaqVersion,
  activateCareerHubMatchingPolicy,
  createCareerHubFaqVersion,
  getCareerHubAdminCatalogue,
  getCareerHubAdminConfiguration,
  getCareerHubAdminEmployerDocument,
  getCareerHubAdminCandidateDocument,
  getCareerHubCandidateReviewQueue,
  getCareerHubCandidateReviewDetail,
  reviewCareerHubCandidateDocument,
  reviewCareerHubCandidateProfile,
  verifyCareerHubCandidatePortfolioRecord,
  getCareerHubEmployerReviewQueue,
  getCareerHubOpportunityReviewQueue,
  reviewCareerHubEmployer,
  reviewCareerHubEmployerDocument,
  reviewCareerHubOpportunity,
  saveCareerHubCatalogueItem
} from '../../api/client';

const TABS = [
  ['candidates', 'Candidate review'],
  ['employers', 'Employer verification'],
  ['opportunities', 'Opportunity moderation'],
  ['configuration', 'Policies and controls'],
  ['catalogue', 'Career classifications']
];

export default function CareerHubAdminWorkspace() {
  const [tab, setTab] = useState('employers');
  const [candidateQueue, setCandidateQueue] = useState([]);
  const [candidateDetail, setCandidateDetail] = useState(null);
  const [selectedCandidate, setSelectedCandidate] = useState('');
  const [employers, setEmployers] = useState([]);
  const [opportunities, setOpportunities] = useState([]);
  const [configuration, setConfiguration] = useState({});
  const [catalogue, setCatalogue] = useState({});
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [reasons, setReasons] = useState({});

  const load = useCallback(async () => {
    const [submittedCandidates, reviewCandidates, employerQueue, opportunityQueue, config, catalogues] = await Promise.all([
      getCareerHubCandidateReviewQueue('submitted'),
      getCareerHubCandidateReviewQueue('under_review'),
      getCareerHubEmployerReviewQueue(),
      getCareerHubOpportunityReviewQueue(),
      getCareerHubAdminConfiguration(),
      getCareerHubAdminCatalogue()
    ]);
    setCandidateQueue([...(submittedCandidates?.candidates || []), ...(reviewCandidates?.candidates || [])]);
    setEmployers(employerQueue?.employers || []);
    setOpportunities(opportunityQueue?.opportunities || []);
    setConfiguration(config || {});
    setCatalogue(catalogues || {});
  }, []);

  useEffect(() => {
    let active = true;
    load().catch(() => { if (active) setError('Career Hub administration is unavailable or your account lacks the required permission.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [load]);

  async function run(action, key, successMessage) {
    setWorking(key);
    setError('');
    setMessage('');
    try {
      await action();
      await load();
      setMessage(successMessage);
    } catch (actionError) {
      setError(actionError?.message || 'The administrative action could not be completed.');
    } finally {
      setWorking('');
    }
  }

  async function openCandidate(userId) {
    setSelectedCandidate(userId);
    setCandidateDetail(null);
    setError('');
    try {
      const detail = await getCareerHubCandidateReviewDetail(userId);
      setCandidateDetail(detail);
    } catch (detailError) {
      setError(detailError?.message || 'Candidate review details could not be loaded.');
    }
  }

  async function openCandidateDocument(documentId) {
    try {
      const result = await getCareerHubAdminCandidateDocument(documentId);
      window.open(result.review_url, '_blank', 'noopener,noreferrer');
    } catch (actionError) {
      setError(actionError?.message || 'The private candidate document could not be opened.');
    }
  }

  async function reviewCandidateDocument(documentId, approved) {
    const reason = reasons[documentId] || reasons[selectedCandidate] || '';
    if (!approved && !reason.trim()) {
      setError('A rejection reason is required.');
      return;
    }
    await run(
      () => reviewCareerHubCandidateDocument({
        document_id: documentId,
        next_status: approved ? 'approved' : 'rejected',
        scan_status: approved ? 'clean' : 'not_scanned',
        reason: reason || null
      }),
      documentId,
      approved ? 'Candidate document approved after security review.' : 'Candidate document rejected.'
    );
    if (selectedCandidate) await openCandidate(selectedCandidate);
  }

  async function reviewCandidateRecord(candidateId, recordType, recordId, verified) {
    const reason = reasons[recordId] || reasons[candidateId] || '';
    if (!verified && !reason.trim()) {
      setError('A rejection reason is required.');
      return;
    }
    await run(
      () => verifyCareerHubCandidatePortfolioRecord({
        candidate_user_id: candidateId,
        record_type: recordType,
        record_id: recordId,
        next_status: verified ? 'verified' : 'rejected',
        reason: reason || null
      }),
      recordId,
      `${recordType} review updated.`
    );
    await openCandidate(candidateId);
  }

  async function moderateCandidate(candidateId, nextStatus) {
    const reason = reasons[candidateId] || '';
    if (['needs_changes', 'suspended'].includes(nextStatus) && !reason.trim()) {
      setError('A reason is required for this candidate status change.');
      return;
    }
    await run(
      () => reviewCareerHubCandidateProfile({
        candidate_user_id: candidateId,
        next_status: nextStatus,
        reason: reason || null
      }),
      candidateId,
      `Candidate profile moved to ${nextStatus.replaceAll('_', ' ')}.`
    );
    await openCandidate(candidateId);
  }

  async function openEmployerDocument(documentId) {
    try {
      const result = await getCareerHubAdminEmployerDocument(documentId);
      window.open(result.review_url, '_blank', 'noopener,noreferrer');
    } catch (actionError) {
      setError(actionError?.message || 'The private document could not be opened.');
    }
  }

  async function reviewEmployerDocument(documentId, approved, employerId) {
    const reason = reasons[documentId] || reasons[employerId] || '';
    if (!approved && !reason.trim()) {
      setError('A rejection reason is required.');
      return;
    }
    await run(
      () => reviewCareerHubEmployerDocument({
        document_id: documentId,
        next_status: approved ? 'approved' : 'rejected',
        scan_status: approved ? 'clean' : 'not_scanned',
        reason: reason || null
      }),
      documentId,
      approved ? 'Document approved after security review.' : 'Document rejected.'
    );
  }

  async function moderateEmployer(employerId, nextStatus) {
    const reason = reasons[employerId] || '';
    if (nextStatus !== 'verified' && !reason.trim()) {
      setError('A reason is required for this employer status change.');
      return;
    }
    await run(
      () => reviewCareerHubEmployer({ employer_id: employerId, next_status: nextStatus, reason: reason || null }),
      employerId,
      `Employer status updated to ${nextStatus.replaceAll('_', ' ')}.`
    );
  }

  async function moderateOpportunity(opportunityId, nextStatus) {
    const reason = reasons[opportunityId] || '';
    if (nextStatus === 'rejected' && !reason.trim()) {
      setError('A rejection reason is required.');
      return;
    }
    await run(
      () => reviewCareerHubOpportunity({ opportunity_id: opportunityId, next_status: nextStatus, reason: reason || null }),
      opportunityId,
      `Opportunity ${nextStatus}.`
    );
  }

  async function toggleCatalogueItem(key, item) {
    const config = catalogue[key] || [];
    const field = item.code ? 'code' : 'id';
    const id = item[field];
    await run(
      () => saveCareerHubCatalogueItem(key, id, { is_active: !item.is_active }),
      `${key}:${id}`,
      `Classification ${item.is_active ? 'deactivated' : 'activated'}.`
    );
  }

  async function createFaqVersion() {
    await run(createCareerHubFaqVersion, 'faq-version', 'A new draft FAQ version has been created.');
  }

  if (loading) return <CareerHubFrame audience="admin" title="Career Hub administration"><p className="text-sm text-slate-500">Loading administrative queues…</p></CareerHubFrame>;

  return (
    <CareerHubFrame audience="admin" title="Career Hub administration" description="Manage verification, opportunity moderation, service policies, compensation benchmarks, matching controls, exchange rates, and database-backed classifications.">
      {error && <p className="mb-4 text-sm font-semibold text-red-700" role="alert">{error}</p>}
      {message && <p className="mb-4 text-sm font-semibold text-emerald-700" role="status">{message}</p>}
      <nav className="mb-6 flex flex-wrap gap-2 border-b border-slate-200 pb-4" aria-label="Administration sections">
        {TABS.map(([key, label]) => <button key={key} type="button" onClick={() => setTab(key)} className={`rounded-xl px-4 py-2.5 text-xs font-bold transition ${tab === key ? 'bg-primary-800 text-white' : 'border border-slate-300 text-slate-700 hover:bg-slate-50'}`}>{label}</button>)}
      </nav>

      {tab === 'candidates' && (
        <section>
          <h2 className="text-xl font-extrabold text-primary-950">Candidate profile review</h2>
          <div className="mt-4 grid gap-7 lg:grid-cols-[0.8fr_1.2fr]">
            <div className="divide-y divide-slate-200">
              {candidateQueue.map(candidate => (
                <button key={candidate.user_id} type="button" onClick={() => openCandidate(candidate.user_id)} className={`block w-full py-4 text-left ${selectedCandidate === candidate.user_id ? 'border-l-4 border-primary-700 pl-3' : ''}`}>
                  <span className="block text-sm font-bold text-slate-800">{candidate.professional_title || 'Scientific professional'}</span>
                  <span className="mt-1 block text-xs text-slate-500">{candidate.country_code} · {candidate.profile_status} · submitted {candidate.submitted_at ? new Date(candidate.submitted_at).toLocaleDateString() : '—'}</span>
                </button>
              ))}
              {candidateQueue.length === 0 && <p className="py-4 text-sm text-slate-500">No candidate profiles are awaiting review.</p>}
            </div>
            <div>
              {!candidateDetail && <p className="text-sm text-slate-500">Select a candidate to review their submitted profile and supporting records.</p>}
              {candidateDetail && (
                <div className="space-y-7">
                  <section>
                    <p className="text-xs font-bold uppercase tracking-wide text-primary-700">Candidate profile</p>
                    <h3 className="mt-1 text-xl font-extrabold text-primary-950">{candidateDetail.profile?.professional_title}</h3>
                    <p className="mt-2 text-sm leading-6 text-slate-700">{candidateDetail.profile?.professional_summary}</p>
                    <p className="mt-2 text-xs text-slate-500">{candidateDetail.profile?.years_experience} years · {[candidateDetail.profile?.region, candidateDetail.profile?.country_code].filter(Boolean).join(', ')}</p>
                  </section>
                  <section>
                    <h4 className="text-sm font-extrabold text-slate-800">Qualifications</h4>
                    {(candidateDetail.qualifications || []).map(item => (
                      <div key={item.id} className="mt-3 border-b border-slate-100 pb-3">
                        <p className="text-sm font-semibold text-slate-800">{item.award_title || item.qualification_name || item.qualification_id}</p>
                        <p className="mt-1 text-xs text-slate-500">{item.institution_name} · {item.verification_status}</p>
                        {item.verification_status !== 'verified' && <div className="mt-2 flex gap-2"><button type="button" onClick={() => reviewCandidateRecord(selectedCandidate, 'qualification', item.id, true)} className="text-xs font-bold text-emerald-700 underline">Verify</button><button type="button" onClick={() => reviewCandidateRecord(selectedCandidate, 'qualification', item.id, false)} className="text-xs font-bold text-red-700 underline">Reject</button></div>}
                      </div>
                    ))}
                  </section>
                  <section>
                    <h4 className="text-sm font-extrabold text-slate-800">Professional credentials</h4>
                    {(candidateDetail.credentials || []).map(item => (
                      <div key={item.id} className="mt-3 border-b border-slate-100 pb-3">
                        <p className="text-sm font-semibold text-slate-800">{item.credential_name || item.credential_id}</p>
                        <p className="mt-1 text-xs text-slate-500">{item.registration_number} · {item.verification_status}</p>
                        {item.verification_status !== 'verified' && <div className="mt-2 flex gap-2"><button type="button" onClick={() => reviewCandidateRecord(selectedCandidate, 'credential', item.id, true)} className="text-xs font-bold text-emerald-700 underline">Verify</button><button type="button" onClick={() => reviewCandidateRecord(selectedCandidate, 'credential', item.id, false)} className="text-xs font-bold text-red-700 underline">Reject</button></div>}
                      </div>
                    ))}
                  </section>
                  <section>
                    <h4 className="text-sm font-extrabold text-slate-800">Private supporting documents</h4>
                    {(candidateDetail.documents || []).map(document => (
                      <div key={document.id} className="mt-3 border-b border-slate-100 pb-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div><p className="text-sm font-semibold text-slate-800">{document.original_filename}</p><p className="mt-1 text-xs text-slate-500">{document.document_type} · {document.status} · {document.scan_status}</p></div>
                          <button type="button" onClick={() => openCandidateDocument(document.id)} className="text-xs font-bold text-primary-800 underline">Open file</button>
                        </div>
                        {document.status === 'uploaded' && <div className="mt-2 flex gap-2"><button type="button" onClick={() => reviewCandidateDocument(document.id, true)} className="text-xs font-bold text-emerald-700 underline">Approve · attest clean</button><button type="button" onClick={() => reviewCandidateDocument(document.id, false)} className="text-xs font-bold text-red-700 underline">Reject</button></div>}
                      </div>
                    ))}
                  </section>
                  <ReasonField value={reasons[selectedCandidate] || ''} onChange={value => setReasons(current => ({ ...current, [selectedCandidate]: value }))} />
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => moderateCandidate(selectedCandidate, 'verified')} className="rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white">Verify profile</button>
                    <button type="button" onClick={() => moderateCandidate(selectedCandidate, 'needs_changes')} className="rounded-xl border border-amber-400 px-4 py-2.5 text-xs font-bold text-amber-800">Request changes</button>
                    <button type="button" onClick={() => moderateCandidate(selectedCandidate, 'suspended')} className="rounded-xl border border-red-300 px-4 py-2.5 text-xs font-bold text-red-700">Suspend profile</button>
                  </div>
                  <p className="text-xs leading-5 text-slate-500">Exact candidate compensation expectations are intentionally excluded from the administrator review detail response.</p>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {tab === 'employers' && (
        <section>
          <h2 className="text-xl font-extrabold text-primary-950">Employer verification queue</h2>
          {employers.length === 0 && <p className="mt-4 text-sm text-slate-500">No organizations are waiting for verification review.</p>}
          <div className="divide-y divide-slate-200">
            {employers.map(employer => (
              <article key={employer.id} className="py-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-extrabold text-primary-950">{employer.display_name}</h3>
                    <p className="mt-1 text-sm text-slate-600">{employer.legal_name} · {employer.organization_type} · {employer.country_code}</p>
                    <p className="mt-1 text-xs text-slate-500">{employer.registration_number || 'No registration number supplied'} · {employer.contact_email}</p>
                  </div>
                  <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">{employer.verification_status}</span>
                </div>
                <div className="mt-4">
                  <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-700">Supporting documents</h4>
                  {(employer.documents || []).map(document => (
                    <div key={document.id} className="mt-3 border-l-2 border-slate-200 pl-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-slate-800">{document.original_filename}</p>
                          <p className="mt-1 text-xs text-slate-500">{document.document_type} · {document.status} · security scan: {document.scan_status}</p>
                        </div>
                        <button type="button" onClick={() => openEmployerDocument(document.id)} className="text-xs font-bold text-primary-800 underline">Open private file</button>
                      </div>
                      {document.status === 'uploaded' && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button type="button" disabled={working === document.id} onClick={() => reviewEmployerDocument(document.id, true, employer.id)} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Approve · attest clean</button>
                          <button type="button" disabled={working === document.id} onClick={() => reviewEmployerDocument(document.id, false, employer.id)} className="rounded-lg border border-red-300 px-3 py-2 text-xs font-bold text-red-700 disabled:opacity-50">Reject document</button>
                        </div>
                      )}
                    </div>
                  ))}
                  {(!employer.documents || employer.documents.length === 0) && <p className="mt-2 text-xs text-slate-500">No verification documents uploaded.</p>}
                </div>
                <ReasonField value={reasons[employer.id] || ''} onChange={value => setReasons(current => ({ ...current, [employer.id]: value }))} />
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" disabled={working === employer.id} onClick={() => moderateEmployer(employer.id, 'verified')} className="rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">Verify organization</button>
                  <button type="button" disabled={working === employer.id} onClick={() => moderateEmployer(employer.id, 'rejected')} className="rounded-xl border border-red-300 px-4 py-2.5 text-xs font-bold text-red-700 disabled:opacity-50">Reject organization</button>
                  <button type="button" disabled={working === employer.id} onClick={() => moderateEmployer(employer.id, 'under_review')} className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-700 disabled:opacity-50">Keep under review</button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {tab === 'opportunities' && (
        <section>
          <h2 className="text-xl font-extrabold text-primary-950">Opportunity moderation queue</h2>
          {opportunities.length === 0 && <p className="mt-4 text-sm text-slate-500">No opportunities are awaiting moderation.</p>}
          <div className="divide-y divide-slate-200">
            {opportunities.map(opportunity => (
              <article key={opportunity.id} className="py-6">
                <p className="text-xs font-bold uppercase tracking-wide text-primary-700">{opportunity.employer_name}</p>
                <h3 className="mt-1 text-lg font-extrabold text-primary-950">{opportunity.title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-700">{opportunity.summary}</p>
                <p className="mt-2 text-xs text-slate-500">{opportunity.country_code} · {opportunity.minimum_experience_years} years minimum · {opportunity.positions_available} positions</p>
                {opportunity.compensation && <p className="mt-2 text-sm font-bold text-slate-800">{opportunity.compensation.currency_code} {Number(opportunity.compensation.minimum_amount).toLocaleString()}–{Number(opportunity.compensation.maximum_amount).toLocaleString()} · {opportunity.compensation.pay_basis}</p>}
                <ReasonField value={reasons[opportunity.id] || ''} onChange={value => setReasons(current => ({ ...current, [opportunity.id]: value }))} />
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" disabled={working === opportunity.id} onClick={() => moderateOpportunity(opportunity.id, 'published')} className="rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">Approve and publish</button>
                  <button type="button" disabled={working === opportunity.id} onClick={() => moderateOpportunity(opportunity.id, 'rejected')} className="rounded-xl border border-red-300 px-4 py-2.5 text-xs font-bold text-red-700 disabled:opacity-50">Reject</button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {tab === 'configuration' && (
        <section className="space-y-9">
          <div>
            <h2 className="text-xl font-extrabold text-primary-950">Career Hub terms</h2>
            {(configuration.terms || []).map(policy => (
              <article key={policy.id} className="mt-4 border-b border-slate-200 pb-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div><h3 className="font-bold text-slate-800">{policy.title} · v{policy.version}</h3><p className="mt-1 text-xs text-slate-500">{policy.status}</p><details className="mt-2"><summary className="cursor-pointer text-xs font-bold text-primary-800">Review policy text</summary><pre className="mt-2 whitespace-pre-wrap font-sans text-xs leading-6 text-slate-600">{policy.policy_text}</pre></details></div>
                  {policy.status === 'draft' && <button type="button" disabled={working === policy.id} onClick={() => run(() => activateCareerHubAdminPolicy(policy.id), policy.id, 'Terms version activated.')} className="rounded-lg border border-primary-700 px-3 py-2 text-xs font-bold text-primary-900">Activate version</button>}
                </div>
              </article>
            ))}
            <p className="mt-3 text-xs leading-5 text-amber-800">The initial terms are a draft and require legal review before activation.</p>
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-primary-950">Compensation policy versions</h2>
            {(configuration.compensation_policies || []).map(policy => (
              <article key={policy.id} className="mt-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div><h3 className="font-bold text-slate-800">{policy.policy_key} · v{policy.version}</h3><p className="mt-1 text-xs text-slate-500">{policy.currency_code} {Number(policy.benchmark_amount).toLocaleString()} · {policy.status}</p><p className="mt-1 text-xs text-slate-500">{policy.benchmark_scope}</p></div>
                {policy.status === 'draft' && <button type="button" disabled={working === policy.id} onClick={() => run(() => activateCareerHubCompensationPolicy(policy.id), policy.id, 'Compensation policy activated.')} className="rounded-lg border border-primary-700 px-3 py-2 text-xs font-bold text-primary-900">Activate policy</button>}
              </article>
            ))}
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-primary-950">Matching weights</h2>
            {(configuration.matching_policies || []).map(policy => (
              <article key={policy.id} className="mt-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div><h3 className="font-bold text-slate-800">Matching policy v{policy.version}</h3><p className="mt-1 text-xs text-slate-500">{policy.status} · total weight {Object.values(policy.dimension_weights || {}).reduce((sum, value) => sum + Number(value), 0)}</p></div>
                {policy.status === 'draft' && <button type="button" onClick={() => run(() => activateCareerHubMatchingPolicy(policy.id), policy.id, 'Matching policy activated.')} className="rounded-lg border border-primary-700 px-3 py-2 text-xs font-bold text-primary-900">Activate weights</button>}
              </article>
            ))}
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-primary-950">Exchange rates</h2>
            {(configuration.exchange_rates || []).map(rate => (
              <article key={rate.id} className="mt-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div><h3 className="font-bold text-slate-800">{rate.base_currency_code} → {rate.quote_currency_code}: {rate.rate}</h3><p className="mt-1 text-xs text-slate-500">{rate.rate_source} · {rate.status} · effective {new Date(rate.effective_from).toLocaleDateString()}</p></div>
                {rate.status === 'draft' && <button type="button" onClick={() => run(() => activateCareerHubExchangeRate(rate.id), rate.id, 'Exchange rate activated.')} className="rounded-lg border border-primary-700 px-3 py-2 text-xs font-bold text-primary-900">Activate rate</button>}
              </article>
            ))}
            <p className="mt-3 text-xs leading-5 text-slate-500">Only administrator-approved, timestamped rates are used to normalize cross-currency salary comparisons. No exchange rate is inferred or invented.</p>
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-primary-950">Frequently asked questions</h2>
            {(configuration.faq_versions || []).map(version => (
              <div key={version.id} className="mt-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                <p className="text-sm font-bold text-slate-800">FAQ version {version.version} · {version.status}</p>
                {version.status === 'draft' && <button type="button" onClick={() => run(() => activateCareerHubFaqVersion(version.id), version.id, 'FAQ version activated.')} className="rounded-lg border border-primary-700 px-3 py-2 text-xs font-bold text-primary-900">Publish FAQs</button>}
              </div>
            ))}
            <button type="button" onClick={createFaqVersion} className="mt-4 rounded-xl border border-primary-700 px-4 py-2.5 text-xs font-bold text-primary-900">Create FAQ draft version</button>
          </div>
        </section>
      )}

      {tab === 'catalogue' && (
        <section>
          <h2 className="text-xl font-extrabold text-primary-950">Database-managed classifications</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">Career options remain in the database. Deactivate outdated entries rather than deleting them so historical profiles and opportunities retain their references.</p>
          <div className="mt-5 grid gap-8 md:grid-cols-2">
            {Object.entries(catalogue).map(([key, items]) => (
              <div key={key}>
                <h3 className="text-sm font-extrabold capitalize text-primary-900">{key.replaceAll('_', ' ')}</h3>
                <div className="mt-2 divide-y divide-slate-100">
                  {(items || []).map(item => {
                    const itemId = item.code || item.id;
                    const label = item.name || item.title || item.code || item.slug;
                    return (
                      <div key={itemId} className="flex items-center justify-between gap-3 py-2">
                        <div><p className="text-xs font-semibold text-slate-800">{label}</p><p className="text-[11px] text-slate-500">{item.code || item.slug || itemId}</p></div>
                        <button type="button" disabled={working === `${key}:${itemId}`} onClick={() => toggleCatalogueItem(key, item)} className={`rounded-lg px-3 py-1.5 text-[11px] font-bold ${item.is_active ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>{item.is_active ? 'Active' : 'Inactive'}</button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </CareerHubFrame>
  );
}

function ReasonField({ value, onChange }) {
  return <label className="mt-4 block"><span className="mb-2 block text-xs font-bold text-slate-600">Review reason / notes</span><textarea rows="2" maxLength="2000" value={value} onChange={event => onChange(event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900" /></label>;
}
