import { useCallback, useEffect, useState } from 'react';
import CareerHubFrame from './CareerHubFrame';
import {
  activateCareerHubAdminPolicy,
  activateCareerHubCompensationPolicy,
  activateCareerHubExchangeRate,
  activateCareerHubFaqVersion,
  activateCareerHubMatchingPolicy,
  createCareerHubFaqVersion,
  saveCareerHubFaqItem,
  saveCareerHubAdminPolicy,
  saveCareerHubCompensationPolicy,
  createCareerHubExchangeRate,
  saveCareerHubMatchingPolicy,
  getCareerHubAdminCatalogue,
  getCareerHubAdminConfiguration,
  getCareerHubAdminEmployerDocument,
  getCareerHubAdminCandidateDocument,
  getCareerHubCandidateReviewQueue,
  getCareerHubCandidateReviewDetail,
  reviewCareerHubCandidateDocument,
  reviewCareerHubCandidateProfile,
  verifyCareerHubCandidatePortfolioRecord,
  getCareerHubRegistryCatalogue,
  getCareerHubRegistryReviewQueue,
  runCareerHubEmployerRegistryCheck,
  recordCareerHubManualRegistryCheck,
  getCareerHubOpportunityReviewQueue,
  reviewCareerHubEmployer,
  reviewCareerHubEmployerDocument,
  reviewCareerHubOpportunity,
  saveCareerHubCatalogueItem
} from '../../api/client';

const TABS = [
  ['candidates', 'Candidate review'],
  ['employers', 'Employer verification'],
  ['registries', 'Country registries'],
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
  const [registryCatalogue, setRegistryCatalogue] = useState({ authorities: [], requirements: [] });
  const [registryForms, setRegistryForms] = useState({});
  const [opportunities, setOpportunities] = useState([]);
  const [configuration, setConfiguration] = useState({});
  const [catalogue, setCatalogue] = useState({});
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [reasons, setReasons] = useState({});
  const [policyForm, setPolicyForm] = useState({ policy_id: null, title: 'Career Hub Terms and Conditions', policy_text: '' });
  const [faqDraftId, setFaqDraftId] = useState('');
  const [faqForm, setFaqForm] = useState({ category: 'General', question: '', answer: '', display_order: 0, is_active: true });
  const [compensationForm, setCompensationForm] = useState({ policy_key: '', employment_type_id: '', qualification_level_id: '', benchmark_amount: '', currency_code: '', compensation_period_id: '', benchmark_scope: '', policy_statement: '' });
  const [exchangeForm, setExchangeForm] = useState({ base_currency_code: '', quote_currency_code: '', rate: '', rate_source: '', effective_from: new Date().toISOString().slice(0, 16) });
  const [matchingWeights, setMatchingWeights] = useState({});
  const [catalogueKey, setCatalogueKey] = useState('disciplines');
  const [catalogueJson, setCatalogueJson] = useState('{\n  "slug": "new-discipline",\n  "name": "New discipline",\n  "description": "",\n  "display_order": 1,\n  "is_active": true\n}');

  const load = useCallback(async () => {
    const [submittedCandidates, reviewCandidates, employerQueue, registrySources, opportunityQueue, config, catalogues] = await Promise.all([
      getCareerHubCandidateReviewQueue('submitted'),
      getCareerHubCandidateReviewQueue('under_review'),
      getCareerHubRegistryReviewQueue(),
      getCareerHubRegistryCatalogue(),
      getCareerHubOpportunityReviewQueue(),
      getCareerHubAdminConfiguration(),
      getCareerHubAdminCatalogue()
    ]);
    setCandidateQueue([...(submittedCandidates?.candidates || []), ...(reviewCandidates?.candidates || [])]);
    setEmployers(employerQueue?.employers || []);
    setRegistryCatalogue(registrySources || { authorities: [], requirements: [] });
    setOpportunities(opportunityQueue?.opportunities || []);
    setConfiguration(config || {});
    setCatalogue(catalogues || {});
    const draftPolicy = (config?.terms || []).find(item => item.status === 'draft');
    if (draftPolicy) setPolicyForm({ policy_id: draftPolicy.id, title: draftPolicy.title, policy_text: draftPolicy.policy_text });
    const activeMatching = (config?.matching_policies || []).find(item => item.status === 'active');
    if (activeMatching) setMatchingWeights(activeMatching.dimension_weights || {});
    const draftFaq = (config?.faq_versions || []).find(item => item.status === 'draft');
    if (draftFaq) setFaqDraftId(draftFaq.id);
    const activeCompensation = (config?.compensation_policies || []).find(item => item.status === 'active') || (config?.compensation_policies || []).find(item => item.status === 'draft');
    if (activeCompensation) setCompensationForm(current => ({ ...current, policy_key: activeCompensation.policy_key, employment_type_id: activeCompensation.employment_type_id, qualification_level_id: activeCompensation.qualification_level_id, benchmark_amount: String(activeCompensation.benchmark_amount), currency_code: activeCompensation.currency_code, compensation_period_id: activeCompensation.compensation_period_id, benchmark_scope: activeCompensation.benchmark_scope, policy_statement: activeCompensation.policy_statement }));
    const currencyCodes = (catalogues?.currencies || []).map(item => item.code);
    if (currencyCodes.length) setExchangeForm(current => ({ ...current, base_currency_code: currencyCodes[0], quote_currency_code: currencyCodes[1] || currencyCodes[0] }));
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

  async function runEmployerRegistryCheck(employerId) {
    await run(
      () => runCareerHubEmployerRegistryCheck(employerId),
      `registry:${employerId}`,
      'Registry check completed or referred for documented manual verification.'
    );
  }

  function updateRegistryForm(employerId, field, value) {
    setRegistryForms(current => ({
      ...current,
      [employerId]: { ...(current[employerId] || {}), [field]: value }
    }));
  }

  async function saveManualRegistryCheck(employer) {
    const form = registryForms[employer.id] || {};
    if (!form.registry_reference?.trim() || !form.source_url?.trim()) {
      setError('Enter the official registry reference and the direct official source URL.');
      return;
    }
    if (form.result_status === 'matched' &&
      (!form.checked_name?.trim() || !form.checked_registration_number?.trim() || !form.evidence_document_id)) {
      setError('A successful manual check requires the exact registry name, registration number and an approved registration document.');
      return;
    }
    await run(
      () => recordCareerHubManualRegistryCheck({
        employer_id: employer.id,
        result_status: form.result_status || 'matched',
        registry_reference: form.registry_reference.trim(),
        checked_name: form.checked_name?.trim() || null,
        checked_registration_number: form.checked_registration_number?.trim() || null,
        source_url: form.source_url.trim(),
        evidence_document_id: form.evidence_document_id || null,
        notes: form.notes?.trim() || null
      }),
      `registry-manual:${employer.id}`,
      'Manual registry result saved to the verification history.'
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

  async function savePolicyDraft(event) {
    event.preventDefault();
    await run(() => saveCareerHubAdminPolicy(policyForm), 'policy-draft', 'Terms draft saved.');
  }

  async function createFaqVersion() {
    setWorking('faq-version');
    setError('');
    try {
      const result = await createCareerHubFaqVersion();
      setFaqDraftId(result.faq_version_id);
      await load();
      setMessage('A new draft FAQ version has been created.');
    } catch (actionError) {
      setError(actionError?.message || 'A draft FAQ version could not be created.');
    } finally {
      setWorking('');
    }
  }

  async function addFaqItem(event) {
    event.preventDefault();
    if (!faqDraftId) {
      setError('Create or select a draft FAQ version first.');
      return;
    }
    await run(() => saveCareerHubFaqItem({ faq_version_id: faqDraftId, item_id: null, ...faqForm }), 'faq-item', 'FAQ item saved to the draft version.');
    setFaqForm({ category: 'General', question: '', answer: '', display_order: 0, is_active: true });
  }

  async function createCompensationPolicy(event) {
    event.preventDefault();
    const policy = { ...compensationForm, benchmark_amount: Number(compensationForm.benchmark_amount) };
    await run(() => saveCareerHubCompensationPolicy(policy), 'compensation-policy', 'Compensation policy draft saved.');
  }

  async function createExchangeRate(event) {
    event.preventDefault();
    await run(() => createCareerHubExchangeRate({ ...exchangeForm, rate: Number(exchangeForm.rate), effective_from: new Date(exchangeForm.effective_from).toISOString() }), 'exchange-rate', 'Exchange rate saved as a draft for approval.');
  }

  async function addCatalogueEntry(event) {
    event.preventDefault();
    let data;
    try {
      data = JSON.parse(catalogueJson);
    } catch {
      setError('Catalogue data must be valid JSON.');
      return;
    }
    await run(() => saveCareerHubCatalogueItem(catalogueKey, null, data), 'catalogue-create', 'New catalogue entry saved.');
  }

  async function createMatchingPolicy(event) {
    event.preventDefault();
    await run(() => saveCareerHubMatchingPolicy(matchingWeights), 'matching-policy', 'Matching policy saved as a draft.');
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
                <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-extrabold text-slate-800">Official registry verification</h4>
                      <p className="mt-1 text-xs text-slate-600">{registryCatalogue.authorities?.find(item => item.country_code === employer.country_code)?.authority_name || 'Registry authority not configured'}</p>
                    </div>
                    <button type="button" disabled={working === `registry:${employer.id}`} onClick={() => runEmployerRegistryCheck(employer.id)} className="rounded-lg bg-primary-800 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Run registry check</button>
                  </div>
                  {(() => {
                    const authority = registryCatalogue.authorities?.find(item => item.country_code === employer.country_code);
                    const latest = employer.latest_registry_check;
                    const form = registryForms[employer.id] || {};
                    const requirements = (registryCatalogue.requirements || []).filter(item => item.country_code === employer.country_code && item.organization_type === employer.organization_type);
                    return (
                      <>
                        {authority && <div className="mt-3 text-xs leading-5 text-slate-600">
                          <p><span className="font-semibold">Access method:</span> {authority.access_mode.replaceAll('_', ' ')}</p>
                          <p>{authority.access_notes}</p>
                          <a href={authority.registry_url} target="_blank" rel="noreferrer" className="mt-1 inline-block font-bold text-primary-800 underline">Open official registry</a>
                        </div>}
                        <div className="mt-3 rounded-xl bg-white p-3">
                          <p className="text-xs font-bold text-slate-700">Latest result</p>
                          <p className="mt-1 text-sm font-semibold text-slate-900">{latest ? latest.result_status.replaceAll('_', ' ') : 'Not checked'}</p>
                          {latest && <p className="mt-1 text-xs leading-5 text-slate-500">{latest.notes || 'No additional notes'} · {new Date(latest.checked_at).toLocaleString()}</p>}
                          {latest?.source_url && <a href={latest.source_url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs font-semibold text-primary-800 underline">View recorded registry source</a>}
                        </div>
                        {requirements.length > 0 && <div className="mt-3">
                          <p className="text-xs font-bold text-slate-700">Country and organisation requirements</p>
                          <div className="mt-2 space-y-2">
                            {requirements.map(item => <div key={item.id} className="rounded-lg bg-white p-2.5">
                              <p className="text-xs font-semibold text-slate-800">{item.requirement_name}{item.is_mandatory ? ' · Required' : ' · Conditional'}</p>
                              <p className="mt-1 text-xs leading-5 text-slate-500">{item.condition_text || item.guidance}</p>
                            </div>)}
                          </div>
                        </div>}
                        {(registryCatalogue.sector_regulators || []).filter(item => item.country_code === employer.country_code && item.applies_to_types.includes(employer.organization_type)).length === 0 && (
                          <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">No public sector-regulator source is configured for this organisation type. Record a documented manual check with the competent authority before approving the organisation.</p>
                        )}
                        {(registryCatalogue.sector_regulators || []).filter(item => item.country_code === employer.country_code && item.applies_to_types.includes(employer.organization_type)).length > 0 && (
                          <div className="mt-3">
                            <p className="text-xs font-bold text-slate-700">Sector regulator sources</p>
                            <div className="mt-2 space-y-2">
                              {(registryCatalogue.sector_regulators || []).filter(item => item.country_code === employer.country_code && item.applies_to_types.includes(employer.organization_type)).map(item => (
                                <div key={item.id} className="rounded-lg bg-white p-3">
                                  <p className="text-xs font-semibold text-slate-800">{item.authority_name}</p>
                                  <p className="mt-1 text-xs leading-5 text-slate-500">{item.verification_notes}</p>
                                  <a href={item.registry_url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs font-bold text-primary-800 underline">Open regulator source</a>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                        <div className="mt-4 border-t border-slate-200 pt-4">
                          <p className="text-xs font-bold text-slate-700">Record an official manual search</p>
                          <p className="mt-1 text-xs leading-5 text-slate-500">Use this only after checking the authority’s official registry. A successful result requires an approved registration document.</p>
                          <div className="mt-3 grid gap-2 sm:grid-cols-2">
                            <select aria-label="Registry result" value={form.result_status || 'matched'} onChange={event => updateRegistryForm(employer.id, 'result_status', event.target.value)} className="min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs">
                              <option value="matched">Legal name and number match</option>
                              <option value="mismatch">Details do not match</option>
                              <option value="inactive">Entity is inactive</option>
                              <option value="not_found">No record found</option>
                              <option value="inconclusive">Inconclusive result</option>
                            </select>
                            <input aria-label="Registry search reference" placeholder="Registry search / report reference" value={form.registry_reference || ''} onChange={event => updateRegistryForm(employer.id, 'registry_reference', event.target.value)} className="min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs" />
                            <input aria-label="Registry legal name" placeholder="Exact legal name returned" value={form.checked_name || ''} onChange={event => updateRegistryForm(employer.id, 'checked_name', event.target.value)} className="min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs" />
                            <input aria-label="Registry registration number" placeholder="Registration number returned" value={form.checked_registration_number || ''} onChange={event => updateRegistryForm(employer.id, 'checked_registration_number', event.target.value)} className="min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs" />
                            <input aria-label="Official registry source URL" placeholder="Direct official result URL (https://…)" value={form.source_url || authority?.registry_url || ''} onChange={event => updateRegistryForm(employer.id, 'source_url', event.target.value)} className="min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:col-span-2" />
                            <select aria-label="Approved registration evidence" value={form.evidence_document_id || ''} onChange={event => updateRegistryForm(employer.id, 'evidence_document_id', event.target.value)} className="min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:col-span-2">
                              <option value="">Select approved registration evidence</option>
                              {(employer.documents || []).filter(item => item.status === 'approved' && item.scan_status === 'clean' && (item.document_type === 'registration_certificate' || (employer.organization_type === 'government' && item.document_type === 'other'))).map(item => <option key={item.id} value={item.id}>{item.original_filename}</option>)}
                            </select>
                            <textarea aria-label="Manual registry notes" placeholder="What did the official registry confirm?" rows="2" value={form.notes || ''} onChange={event => updateRegistryForm(employer.id, 'notes', event.target.value)} className="min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:col-span-2" />
                          </div>
                          <button type="button" disabled={working === `registry-manual:${employer.id}`} onClick={() => saveManualRegistryCheck(employer)} className="mt-3 rounded-lg border border-primary-700 px-3 py-2 text-xs font-bold text-primary-800 disabled:opacity-50">Save manual verification result</button>
                        </div>
                      </>
                    );
                  })()}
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

      {tab === 'registries' && (
        <section>
          <h2 className="text-xl font-extrabold text-primary-950">Official registries across supported countries</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">These are the configured legal-entity authorities for the countries currently enabled in Career Hub. Automated checks are used only where an authorised API is configured; other countries use documented official-source review.</p>
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {(registryCatalogue.authorities || []).map(authority => (
              <article key={authority.country_code} className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-primary-700">{authority.country_code}</p>
                    <h3 className="mt-1 text-sm font-extrabold text-primary-950">{authority.authority_name}</h3>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold uppercase text-slate-700">{authority.access_mode.replaceAll('_', ' ')}</span>
                </div>
                <p className="mt-2 text-xs leading-5 text-slate-600">{authority.access_notes}</p>
                <a href={authority.registry_url} target="_blank" rel="noreferrer" className="mt-3 inline-block text-xs font-bold text-primary-800 underline">Open official source</a>
                <p className="mt-2 text-[11px] text-slate-400">Evidence requirements: {(registryCatalogue.requirements || []).filter(item => item.country_code === authority.country_code).length} · Sector regulators: {(registryCatalogue.sector_regulators || []).filter(item => item.country_code === authority.country_code).length}</p>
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
        <section className="career-hub-admin-section space-y-9">
          <div>
            <h2 className="text-xl font-extrabold text-primary-950">Career Hub terms</h2>
            <form onSubmit={savePolicyDraft} className="mt-4 space-y-3 border-b border-slate-200 pb-5">
              <input aria-label="Policy title" value={policyForm.title} onChange={event => setPolicyForm(value => ({ ...value, title: event.target.value }))} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm" />
              <textarea aria-label="Policy text" rows="12" value={policyForm.policy_text} onChange={event => setPolicyForm(value => ({ ...value, policy_text: event.target.value }))} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-xs leading-6" />
              <button type="submit" disabled={working === 'policy-draft'} className="rounded-lg border border-primary-700 px-3 py-2 text-xs font-bold text-primary-900">Save terms draft</button>
            </form>
            {(configuration.terms || []).map(policy => (
              <article key={policy.id} className="mt-4 border-b border-slate-200 pb-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div><h3 className="font-bold text-slate-800">{policy.title} · v{policy.version}</h3><p className="mt-1 text-xs text-slate-500">{policy.status}</p></div>
                  {policy.status === 'draft' && <button type="button" disabled={working === policy.id} onClick={() => run(() => activateCareerHubAdminPolicy(policy.id), policy.id, 'Terms version activated.')} className="rounded-lg border border-emerald-700 bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Activate version</button>}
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
                {policy.status === 'draft' && <button type="button" disabled={working === policy.id} onClick={() => run(() => activateCareerHubCompensationPolicy(policy.id), policy.id, 'Compensation policy activated.')} className="rounded-lg border border-emerald-700 bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Activate policy</button>}
              </article>
            ))}
          </div>
            <form onSubmit={createCompensationPolicy} className="mt-5 grid gap-3 border-b border-slate-200 pb-5 md:grid-cols-2">
              <input aria-label="Policy key" value={compensationForm.policy_key} onChange={event => setCompensationForm(value => ({ ...value, policy_key: event.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
              <input aria-label="Benchmark amount" type="number" min="1" step="0.01" value={compensationForm.benchmark_amount} onChange={event => setCompensationForm(value => ({ ...value, benchmark_amount: event.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
              <select aria-label="Employment type" value={compensationForm.employment_type_id} onChange={event => setCompensationForm(value => ({ ...value, employment_type_id: event.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm"><option value="">Select employment type</option>{(catalogue.employment_types || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
              <select aria-label="Qualification level" value={compensationForm.qualification_level_id} onChange={event => setCompensationForm(value => ({ ...value, qualification_level_id: event.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm"><option value="">Select qualification level</option>{(catalogue.qualification_levels || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
              <select aria-label="Currency" value={compensationForm.currency_code} onChange={event => setCompensationForm(value => ({ ...value, currency_code: event.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm">{(catalogue.currencies || []).map(item => <option key={item.code} value={item.code}>{item.code}</option>)}</select>
              <select aria-label="Compensation period" value={compensationForm.compensation_period_id} onChange={event => setCompensationForm(value => ({ ...value, compensation_period_id: event.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm"><option value="">Select period</option>{(catalogue.compensation_periods || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
              <textarea aria-label="Benchmark scope" rows="2" value={compensationForm.benchmark_scope} onChange={event => setCompensationForm(value => ({ ...value, benchmark_scope: event.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
              <textarea aria-label="Policy statement" rows="2" value={compensationForm.policy_statement} onChange={event => setCompensationForm(value => ({ ...value, policy_statement: event.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
              <button type="submit" className="career-hub-action-primary w-fit rounded-lg border border-primary-700 px-3 py-2 text-xs font-bold text-primary-900">Save compensation policy draft</button>
            </form>
          <div>
            <h2 className="text-xl font-extrabold text-primary-950">Matching weights</h2>
            {(configuration.matching_policies || []).map(policy => (
              <article key={policy.id} className="mt-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div><h3 className="font-bold text-slate-800">Matching policy v{policy.version}</h3><p className="mt-1 text-xs text-slate-500">{policy.status} · total weight {Object.values(policy.dimension_weights || {}).reduce((sum, value) => sum + Number(value), 0)}</p></div>
                {policy.status === 'draft' && <button type="button" onClick={() => run(() => activateCareerHubMatchingPolicy(policy.id), policy.id, 'Matching policy activated.')} className="rounded-lg border border-emerald-700 bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Activate weights</button>}
              </article>
            ))}
          </div>
            <form onSubmit={createMatchingPolicy} className="mt-4 grid gap-3 border-b border-slate-200 pb-5 sm:grid-cols-2">
              {Object.entries(matchingWeights).map(([key, value]) => (
                <label key={key} className="block text-xs font-bold capitalize text-slate-600">{key.replaceAll('_', ' ')} weight
                  <input type="number" min="0" step="0.1" value={value} onChange={event => setMatchingWeights(current => ({ ...current, [key]: Number(event.target.value) }))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
                </label>
              ))}
              <button type="submit" className="w-fit rounded-lg border border-primary-700 px-3 py-2 text-xs font-bold text-primary-900">Save matching weights draft</button>
            </form>
          <div>
            <h2 className="text-xl font-extrabold text-primary-950">Exchange rates</h2>
            {(configuration.exchange_rates || []).map(rate => (
              <article key={rate.id} className="mt-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div><h3 className="font-bold text-slate-800">{rate.base_currency_code} → {rate.quote_currency_code}: {rate.rate}</h3><p className="mt-1 text-xs text-slate-500">{rate.rate_source} · {rate.status} · effective {new Date(rate.effective_from).toLocaleDateString()}</p></div>
                {rate.status === 'draft' && <button type="button" onClick={() => run(() => activateCareerHubExchangeRate(rate.id), rate.id, 'Exchange rate activated.')} className="rounded-lg border border-emerald-700 bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Activate rate</button>}
              </article>
            ))}
            <p className="mt-3 text-xs leading-5 text-slate-500">Only administrator-approved, timestamped rates are used to normalize cross-currency salary comparisons. No exchange rate is inferred or invented.</p>
          </div>
            <form onSubmit={createExchangeRate} className="mt-4 grid gap-3 border-b border-slate-200 pb-5 sm:grid-cols-2">
              <select aria-label="Base currency" value={exchangeForm.base_currency_code} onChange={event => setExchangeForm(value => ({ ...value, base_currency_code: event.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm">{(catalogue.currencies || []).map(item => <option key={item.code} value={item.code}>{item.code}</option>)}</select>
              <select aria-label="Quote currency" value={exchangeForm.quote_currency_code} onChange={event => setExchangeForm(value => ({ ...value, quote_currency_code: event.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm">{(catalogue.currencies || []).map(item => <option key={item.code} value={item.code}>{item.code}</option>)}</select>
              <input aria-label="Exchange rate" type="number" min="0.00000001" step="any" value={exchangeForm.rate} onChange={event => setExchangeForm(value => ({ ...value, rate: event.target.value }))} placeholder="Rate" className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
              <input aria-label="Exchange rate source" value={exchangeForm.rate_source} onChange={event => setExchangeForm(value => ({ ...value, rate_source: event.target.value }))} placeholder="Source / reference" className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
              <input aria-label="Effective from" type="datetime-local" value={exchangeForm.effective_from} onChange={event => setExchangeForm(value => ({ ...value, effective_from: event.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
              <button type="submit" className="w-fit rounded-lg border border-primary-700 px-3 py-2 text-xs font-bold text-primary-900">Save exchange rate draft</button>
            </form>
          <div>
            <h2 className="text-xl font-extrabold text-primary-950">Frequently asked questions</h2>
            {(configuration.faq_versions || []).map(version => (
              <div key={version.id} className="mt-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                <p className="text-sm font-bold text-slate-800">FAQ version {version.version} · {version.status}</p>
                {version.status === 'draft' && <button type="button" onClick={() => run(() => activateCareerHubFaqVersion(version.id), version.id, 'FAQ version activated.')} className="rounded-lg border border-emerald-700 bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Publish FAQs</button>}
              </div>
            ))}
            <button type="button" onClick={createFaqVersion} className="career-hub-action-primary mt-4 rounded-xl border border-primary-700 px-4 py-2.5 text-xs font-bold text-primary-900">Create FAQ draft version</button>
            <form onSubmit={addFaqItem} className="mt-5 grid gap-3 border-b border-slate-200 pb-5">
              <select aria-label="Draft FAQ version" value={faqDraftId} onChange={event => setFaqDraftId(event.target.value)} className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm"><option value="">Select draft version</option>{(configuration.faq_versions || []).filter(item => item.status === 'draft').map(item => <option key={item.id} value={item.id}>Version {item.version}</option>)}</select>
              <input aria-label="FAQ category" value={faqForm.category} onChange={event => setFaqForm(value => ({ ...value, category: event.target.value }))} placeholder="Category" className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
              <input aria-label="FAQ question" value={faqForm.question} onChange={event => setFaqForm(value => ({ ...value, question: event.target.value }))} placeholder="Question" className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
              <textarea aria-label="FAQ answer" rows="3" value={faqForm.answer} onChange={event => setFaqForm(value => ({ ...value, answer: event.target.value }))} placeholder="Answer" className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
              <input aria-label="Display order" type="number" min="0" value={faqForm.display_order} onChange={event => setFaqForm(value => ({ ...value, display_order: Number(event.target.value) }))} className="w-32 rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
              <button type="submit" className="w-fit rounded-lg border border-primary-700 px-3 py-2 text-xs font-bold text-primary-900">Add FAQ item to draft</button>
            </form>
            {(configuration.faq_items || []).filter(item => item.faq_version_id === faqDraftId).map(item => <p key={item.id} className="mt-2 text-xs text-slate-600">{item.display_order}. {item.question}</p>)}
          </div>
        </section>
      )}

      {tab === 'catalogue' && (
        <section>
          <h2 className="text-xl font-extrabold text-primary-950">Database-managed classifications</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">Career options remain in the database. Deactivate outdated entries rather than deleting them so historical profiles and opportunities retain their references.</p>
          <form onSubmit={addCatalogueEntry} className="mt-5 border-b border-slate-200 pb-6">
            <label className="block text-sm font-bold text-slate-700">Add catalogue entry
              <select value={catalogueKey} onChange={event => setCatalogueKey(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm">
                {Object.keys(catalogue).map(key => <option key={key} value={key}>{key.replaceAll('_', ' ')}</option>)}
              </select>
            </label>
            <textarea aria-label="Catalogue entry JSON" rows="7" value={catalogueJson} onChange={event => setCatalogueJson(event.target.value)} className="mt-3 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 font-mono text-xs leading-5" />
            <p className="mt-2 text-xs leading-5 text-slate-500">Enter the fields for the selected database catalogue. The backend validates allowed columns, references, constraints, and duplicate values. Existing entries should be deactivated rather than deleted.</p>
            <button type="submit" disabled={working === 'catalogue-create'} className="career-hub-action-primary mt-3 rounded-xl border border-primary-700 px-4 py-2.5 text-xs font-bold text-primary-900 disabled:opacity-50">Add entry</button>
          </form>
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
