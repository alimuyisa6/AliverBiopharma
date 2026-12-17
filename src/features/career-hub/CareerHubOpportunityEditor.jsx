import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import CareerHubFrame from './CareerHubFrame';
import {
  getCareerHubEmployerWorkspace,
  getCareerHubEmployerOpportunityDraft,
  getCareerHubPublicInformation,
  getCareerHubTaxonomy,
  acceptCareerHubEmployerTerms,
  saveCareerHubOpportunityDraft,
  submitCareerHubOpportunity
} from '../../api/client';

const INITIAL_OPPORTUNITY = {
  discipline_id: '',
  specialisation_id: '',
  title: '',
  summary: '',
  responsibilities: '',
  employment_type_id: '',
  work_arrangement_id: '',
  country_code: '',
  region: '',
  city: '',
  remote_country_codes: [],
  minimum_experience_years: 0,
  minimum_qualification_level_id: '',
  positions_available: 1,
  application_deadline: ''
};

const INITIAL_COMPENSATION = {
  minimum_amount: '',
  maximum_amount: '',
  currency_code: '',
  compensation_period_id: '',
  pay_basis: '',
  amount_basis: '',
  is_negotiable: false,
  benefits_summary: '',
  policy_id: '',
  policy_acknowledged: false
};

const inputClass = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900';

export default function CareerHubOpportunityEditor() {
  const navigate = useNavigate();
  const { opportunityId: routeOpportunityId } = useParams();
  const [taxonomy, setTaxonomy] = useState({});
  const [workspace, setWorkspace] = useState({ employers: [] });
  const [information, setInformation] = useState({ terms: null });
  const [employerId, setEmployerId] = useState('');
  const [opportunity, setOpportunity] = useState(INITIAL_OPPORTUNITY);
  const [compensation, setCompensation] = useState(INITIAL_COMPENSATION);
  const [qualifications, setQualifications] = useState([]);
  const [credentials, setCredentials] = useState([]);
  const [skills, setSkills] = useState([]);
  const [qualificationChoice, setQualificationChoice] = useState({ qualification_id: '', is_mandatory: true, minimum_level_id: '' });
  const [credentialChoice, setCredentialChoice] = useState({ credential_id: '', is_mandatory: true });
  const [skillChoice, setSkillChoice] = useState({ skill_id: '', is_mandatory: false, minimum_proficiency: '' });
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [opportunityId, setOpportunityId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      getCareerHubTaxonomy(),
      getCareerHubEmployerWorkspace(),
      getCareerHubPublicInformation(),
      routeOpportunityId ? getCareerHubEmployerOpportunityDraft(routeOpportunityId) : Promise.resolve(null)
    ])
      .then(([catalogue, current, publicInfo, draft]) => {
        if (!active) return;
        setTaxonomy(catalogue || {});
        const defaultCountry = catalogue?.countries?.[0]?.code || '';
        const defaultCurrency = catalogue?.currencies?.[0]?.code || '';
        const defaultPayBasis = catalogue?.pay_bases?.[0]?.code || '';
        const defaultAmountBasis = catalogue?.compensation_bases?.[0]?.code || '';
        setOpportunity(current => ({ ...current, country_code: defaultCountry }));
        setCompensation(current => ({ ...current, currency_code: defaultCurrency, pay_basis: defaultPayBasis, amount_basis: defaultAmountBasis }));
        setExchangeForm(current => ({ ...current, base_currency_code: defaultCurrency, quote_currency_code: catalogue?.currencies?.[1]?.code || defaultCurrency }));
        setWorkspace(current || { employers: [] });
        setInformation(publicInfo || { terms: null });
        const employer = (current?.employers || [])[0];
        setEmployerId(employer?.id || '');
        setTermsAccepted(Boolean(employer?.terms_accepted));
        if (draft) {
          setOpportunityId(routeOpportunityId);
          setEmployerId(draft.opportunity.employer_id);
          setTermsAccepted(Boolean((current?.employers || []).find(item => item.id === draft.opportunity.employer_id)?.terms_accepted));
          setOpportunity(Object.fromEntries(Object.keys(INITIAL_OPPORTUNITY).map(key => [key, draft.opportunity[key] ?? INITIAL_OPPORTUNITY[key]])));
          setCompensation({
            ...INITIAL_COMPENSATION,
            ...Object.fromEntries(Object.keys(INITIAL_COMPENSATION).filter(key => key !== 'policy_acknowledged').map(key => [key, draft.compensation?.[key] ?? INITIAL_COMPENSATION[key]])),
            policy_acknowledged: Boolean(draft.compensation?.policy_acknowledged_at)
          });
          setQualifications((draft.qualifications || []).map(item => ({ qualification_id: item.qualification_id, is_mandatory: item.is_mandatory, minimum_level_id: item.minimum_level_id })));
          setCredentials((draft.credentials || []).map(item => ({ credential_id: item.credential_id, is_mandatory: item.is_mandatory })));
          setSkills((draft.skills || []).map(item => ({ skill_id: item.skill_id, is_mandatory: item.is_mandatory, minimum_proficiency: item.minimum_proficiency })));
        }
        const policy = catalogue?.compensation_policies?.[0];
        if (policy) setCompensation(value => ({ ...value, policy_id: policy.id }));
      })
      .catch(() => { if (active) setError('Opportunity classifications could not be loaded.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const specialisations = useMemo(
    () => (taxonomy.specialisations || []).filter(item => item.discipline_id === opportunity.discipline_id),
    [taxonomy.specialisations, opportunity.discipline_id]
  );

  function updateOpportunity(key, value) {
    setOpportunity(current => ({ ...current, [key]: value }));
  }

  function updateCompensation(key, value) {
    setCompensation(current => ({ ...current, [key]: value }));
  }

  function toggleRemoteCountry(code) {
    updateOpportunity('remote_country_codes', opportunity.remote_country_codes.includes(code)
      ? opportunity.remote_country_codes.filter(item => item !== code)
      : [...opportunity.remote_country_codes, code]);
  }

  async function acceptTerms() {
    if (!employerId || !information.terms?.id) return;
    setSaving(true);
    setError('');
    try {
      await acceptCareerHubEmployerTerms(information.terms.id, employerId);
      setTermsAccepted(true);
      setMessage('Current terms accepted for this organization.');
    } catch (acceptError) {
      setError(acceptError?.message || 'Terms acceptance could not be recorded.');
    } finally {
      setSaving(false);
    }
  }

  async function saveDraft() {
    if (!employerId) {
      setError('Register or select an organization before creating an opportunity.');
      return null;
    }
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const result = await saveCareerHubOpportunityDraft({
        employer_id: employerId,
        opportunity_id: opportunityId || null,
        opportunity,
        compensation: {
          ...compensation,
          minimum_amount: Number(compensation.minimum_amount),
          maximum_amount: Number(compensation.maximum_amount)
        },
        qualifications: qualifications.map(item => ({ ...item, minimum_level_id: item.minimum_level_id || null })),
        credentials,
        skills: skills.map(item => ({ ...item, minimum_proficiency: item.minimum_proficiency || null }))
      });
      setOpportunityId(result.opportunity_id);
      setMessage('Opportunity draft saved.');
      return result.opportunity_id;
    } catch (saveError) {
      setError(saveError?.message || 'The opportunity draft could not be saved.');
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function submitForReview() {
    const id = opportunityId || await saveDraft();
    if (!id) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await submitCareerHubOpportunity(id);
      setMessage('Opportunity submitted for moderation. It will not be publicly visible until approved.');
      navigate('/career-hub/employer');
    } catch (submitError) {
      setError(submitError?.message || 'The opportunity could not be submitted.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <CareerHubFrame audience="employer" title="Create an opportunity"><p className="text-sm text-slate-500">Loading classifications…</p></CareerHubFrame>;

  const employer = workspace.employers.find(item => item.id === employerId);
  const policies = taxonomy.compensation_policies || [];

  return (
    <CareerHubFrame audience="employer" title="Create a scientific opportunity" description="Define the actual scientific work, mandatory qualifications and credentials, skills, location, employment conditions, and compensation range.">
      {error && <p className="mb-4 text-sm font-semibold text-red-700" role="alert">{error}</p>}
      {message && <p className="mb-4 text-sm font-semibold text-emerald-700" role="status">{message}</p>}
      {!workspace.employers.length && <p className="mb-5 border-l-4 border-amber-500 bg-amber-50 px-4 py-3 text-sm text-amber-950">Register an organization before creating an opportunity.</p>}
      <div className="mb-6 grid gap-3 md:grid-cols-2">
        <label className="block text-sm font-bold text-slate-700">Organization
          <select value={employerId} onChange={event => { setEmployerId(event.target.value); setTermsAccepted(Boolean(workspace.employers.find(item => item.id === event.target.value)?.terms_accepted)); }} className={`${inputClass} mt-2`}>
            {(workspace.employers || []).map(item => <option key={item.id} value={item.id}>{item.display_name} · {item.verification_status}</option>)}
          </select>
        </label>
        <div className="self-end text-xs leading-5 text-slate-500">Organization verification: {employer?.verification_status || 'not registered'}. Publishing requires verified status.</div>
      </div>

      <section className="career-hub-form-section border-t border-slate-200 py-6">
        <h2 className="text-xl font-extrabold text-primary-950">Role details</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Field label="Scientific discipline"><select required value={opportunity.discipline_id} onChange={event => { updateOpportunity('discipline_id', event.target.value); updateOpportunity('specialisation_id', ''); }} className={inputClass}><option value="">Select discipline</option>{(taxonomy.disciplines || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
          <Field label="Specialisation"><select value={opportunity.specialisation_id} onChange={event => updateOpportunity('specialisation_id', event.target.value)} className={inputClass}><option value="">Select specialisation</option>{specialisations.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
          <Field label="Opportunity title"><input required maxLength="180" value={opportunity.title} onChange={event => updateOpportunity('title', event.target.value)} className={inputClass} /></Field>
          <Field label="Employment type"><select required value={opportunity.employment_type_id} onChange={event => updateOpportunity('employment_type_id', event.target.value)} className={inputClass}><option value="">Select employment type</option>{(taxonomy.employment_types || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
          <Field label="Work arrangement"><select required value={opportunity.work_arrangement_id} onChange={event => updateOpportunity('work_arrangement_id', event.target.value)} className={inputClass}><option value="">Select arrangement</option>{(taxonomy.work_arrangements || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
          <Field label="Minimum relevant experience (years)"><input type="number" min="0" max="60" step="0.5" value={opportunity.minimum_experience_years} onChange={event => updateOpportunity('minimum_experience_years', Number(event.target.value))} className={inputClass} /></Field>
          <Field label="Minimum qualification level"><select value={opportunity.minimum_qualification_level_id} onChange={event => updateOpportunity('minimum_qualification_level_id', event.target.value)} className={inputClass}><option value="">No overall level gate</option>{(taxonomy.qualification_levels || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
          <Field label="Number of positions"><input type="number" min="1" max="500" value={opportunity.positions_available} onChange={event => updateOpportunity('positions_available', Number(event.target.value))} className={inputClass} /></Field>
          <Field label="Country"><select value={opportunity.country_code} onChange={event => updateOpportunity('country_code', event.target.value)} className={inputClass}>{(taxonomy.countries || []).map(item => <option key={item.code} value={item.code}>{item.name}</option>)}</select></Field>
          <Field label="Region / district"><input maxLength="120" value={opportunity.region} onChange={event => updateOpportunity('region', event.target.value)} className={inputClass} /></Field>
          <Field label="City / town"><input maxLength="120" value={opportunity.city} onChange={event => updateOpportunity('city', event.target.value)} className={inputClass} /></Field>
          <Field label="Application deadline"><input type="date" value={opportunity.application_deadline} onChange={event => updateOpportunity('application_deadline', event.target.value)} className={inputClass} /></Field>
        </div>
        <div className="mt-4 grid gap-4">
          <Field label="Role summary"><textarea required rows="3" maxLength="4000" value={opportunity.summary} onChange={event => updateOpportunity('summary', event.target.value)} className={inputClass} /></Field>
          <Field label="Responsibilities"><textarea required rows="5" maxLength="8000" value={opportunity.responsibilities} onChange={event => updateOpportunity('responsibilities', event.target.value)} className={inputClass} /></Field>
        </div>
        <fieldset className="mt-5">
          <legend className="text-sm font-bold text-slate-700">Countries eligible for remote work</legend>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {(taxonomy.countries || []).map(item => <label key={item.code} className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={opportunity.remote_country_codes.includes(item.code)} onChange={() => toggleRemoteCountry(item.code)} className="h-4 w-4 rounded border-slate-300 text-primary-700" />{item.name}</label>)}
          </div>
        </fieldset>
      </section>

      <section className="border-t border-slate-200 py-6">
        <h2 className="text-xl font-extrabold text-primary-950">Mandatory and preferred requirements</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <select aria-label="Qualification requirement" value={qualificationChoice.qualification_id} onChange={event => setQualificationChoice(value => ({ ...value, qualification_id: event.target.value }))} className={inputClass}><option value="">Select qualification</option>{(taxonomy.qualifications || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
          <select aria-label="Minimum level" value={qualificationChoice.minimum_level_id} onChange={event => setQualificationChoice(value => ({ ...value, minimum_level_id: event.target.value }))} className={inputClass}><option value="">Use catalogue level</option>{(taxonomy.qualification_levels || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
          <button type="button" disabled={!qualificationChoice.qualification_id} onClick={() => { setQualifications(value => [...value, qualificationChoice]); setQualificationChoice({ qualification_id: '', is_mandatory: true, minimum_level_id: '' }); }} className="rounded-xl border border-primary-700 px-4 py-2.5 text-xs font-bold text-primary-900 disabled:opacity-40">Add qualification</button>
        </div>
        <label className="mt-3 inline-flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={qualificationChoice.is_mandatory} onChange={event => setQualificationChoice(value => ({ ...value, is_mandatory: event.target.checked }))} className="h-4 w-4 rounded border-slate-300 text-primary-700" />Mandatory requirement</label>
        <RequirementList items={qualifications} getName={item => (taxonomy.qualifications || []).find(value => value.id === item.qualification_id)?.name || item.qualification_id} onRemove={index => setQualifications(value => value.filter((_, itemIndex) => itemIndex !== index))} />

        <div className="mt-7 grid gap-3 md:grid-cols-3">
          <select aria-label="Professional credential requirement" value={credentialChoice.credential_id} onChange={event => setCredentialChoice(value => ({ ...value, credential_id: event.target.value }))} className={inputClass}><option value="">Select professional credential</option>{(taxonomy.professional_credentials || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
          <label className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={credentialChoice.is_mandatory} onChange={event => setCredentialChoice(value => ({ ...value, is_mandatory: event.target.checked }))} className="h-4 w-4 rounded border-slate-300 text-primary-700" />Mandatory licence / credential</label>
          <button type="button" disabled={!credentialChoice.credential_id} onClick={() => { setCredentials(value => [...value, credentialChoice]); setCredentialChoice({ credential_id: '', is_mandatory: true }); }} className="rounded-xl border border-primary-700 px-4 py-2.5 text-xs font-bold text-primary-900 disabled:opacity-40">Add credential</button>
        </div>
        <RequirementList items={credentials} getName={item => (taxonomy.professional_credentials || []).find(value => value.id === item.credential_id)?.name || item.credential_id} onRemove={index => setCredentials(value => value.filter((_, itemIndex) => itemIndex !== index))} />

        <div className="mt-7 grid gap-3 md:grid-cols-4">
          <select aria-label="Required skill" value={skillChoice.skill_id} onChange={event => setSkillChoice(value => ({ ...value, skill_id: event.target.value }))} className={inputClass}><option value="">Select skill</option>{(taxonomy.skills || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
          <select aria-label="Minimum skill proficiency" value={skillChoice.minimum_proficiency} onChange={event => setSkillChoice(value => ({ ...value, minimum_proficiency: event.target.value }))} className={inputClass}><option value="">Any proficiency</option>{(taxonomy.skill_proficiency_levels || []).map(item => <option key={item.code} value={item.code}>{item.name}</option>)}</select>
          <label className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={skillChoice.is_mandatory} onChange={event => setSkillChoice(value => ({ ...value, is_mandatory: event.target.checked }))} className="h-4 w-4 rounded border-slate-300 text-primary-700" />Mandatory skill</label>
          <button type="button" disabled={!skillChoice.skill_id} onClick={() => { setSkills(value => [...value, skillChoice]); setSkillChoice({ skill_id: '', is_mandatory: false, minimum_proficiency: '' }); }} className="rounded-xl border border-primary-700 px-4 py-2.5 text-xs font-bold text-primary-900 disabled:opacity-40">Add skill</button>
        </div>
        <RequirementList items={skills} getName={item => (taxonomy.skills || []).find(value => value.id === item.skill_id)?.name || item.skill_id} onRemove={index => setSkills(value => value.filter((_, itemIndex) => itemIndex !== index))} />
      </section>

      <section className="border-t border-slate-200 py-6">
        <h2 className="text-xl font-extrabold text-primary-950">Compensation range</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">Enter the actual budget range and select the correct payment period and gross/net basis. The backend normalizes comparable ranges before matching.</p>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <Field label="Minimum budget"><input required type="number" min="1" step="0.01" value={compensation.minimum_amount} onChange={event => updateCompensation('minimum_amount', event.target.value)} className={inputClass} /></Field>
          <Field label="Maximum budget"><input required type="number" min="1" step="0.01" value={compensation.maximum_amount} onChange={event => updateCompensation('maximum_amount', event.target.value)} className={inputClass} /></Field>
          <Field label="Currency"><select value={compensation.currency_code} onChange={event => updateCompensation('currency_code', event.target.value)} className={inputClass}>{(taxonomy.currencies || []).map(item => <option key={item.code} value={item.code}>{item.code} · {item.name}</option>)}</select></Field>
          <Field label="Payment period"><select value={compensation.compensation_period_id} onChange={event => updateCompensation('compensation_period_id', event.target.value)} className={inputClass}><option value="">Select period</option>{(taxonomy.compensation_periods || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
          <Field label="Compensation basis"><select value={compensation.amount_basis} onChange={event => updateCompensation('amount_basis', event.target.value)} className={inputClass}>{(taxonomy.compensation_bases || []).map(item => <option key={item.code} value={item.code}>{item.name}</option>)}</select></Field>
          <Field label="Gross / net"><select value={compensation.pay_basis} onChange={event => updateCompensation('pay_basis', event.target.value)} className={inputClass}>{(taxonomy.pay_bases || []).map(item => <option key={item.code} value={item.code}>{item.name}</option>)}</select></Field>
          <Field label="Compensation policy"><select required value={compensation.policy_id} onChange={event => updateCompensation('policy_id', event.target.value)} className={inputClass}><option value="">Select active policy</option>{policies.map(item => <option key={item.id} value={item.id}>{item.policy_key} · v{item.version}</option>)}</select></Field>
          <Field label="Benefits summary"><input maxLength="2000" value={compensation.benefits_summary} onChange={event => updateCompensation('benefits_summary', event.target.value)} className={inputClass} /></Field>
          <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={compensation.is_negotiable} onChange={event => updateCompensation('is_negotiable', event.target.checked)} className="h-4 w-4 rounded border-slate-300 text-primary-700" />Budget is negotiable</label>
        </div>
        <label className="mt-5 flex items-start gap-3 border-l-4 border-primary-600 bg-primary-50 px-4 py-4 text-sm leading-6 text-primary-950">
          <input type="checkbox" checked={compensation.policy_acknowledged} onChange={event => updateCompensation('policy_acknowledged', event.target.checked)} className="mt-1 h-4 w-4 rounded border-slate-300 text-primary-700" />
          I acknowledge the selected versioned Career Hub compensation policy and confirm that the displayed budget is accurate.
        </label>
      </section>

      {information.terms && (
        <section className="border-t border-slate-200 py-6">
          <h2 className="text-sm font-extrabold text-primary-950">Current service terms · version {information.terms.version}</h2>
          <p className="mt-2 text-sm text-slate-600">{termsAccepted ? 'Terms acceptance is recorded for this organization.' : 'Accept the current terms for this organization before submitting the opportunity.'}</p>
          {!termsAccepted && <button type="button" disabled={saving} onClick={acceptTerms} className="career-hub-action-primary mt-3 rounded-xl border border-primary-700 px-4 py-2.5 text-xs font-bold text-primary-900 disabled:opacity-50">Accept current terms</button>}
        </section>
      )}

      <div className="flex flex-wrap gap-3 border-t border-slate-200 pt-6">
        <button type="button" disabled={saving || !employerId || !compensation.policy_id || !compensation.policy_acknowledged} onClick={saveDraft} className="career-hub-action-primary rounded-xl border border-primary-700 px-5 py-3 text-sm font-bold text-primary-900 disabled:opacity-50">{saving ? 'Saving…' : 'Save draft'}</button>
        <button type="button" disabled={saving || !opportunityId || !termsAccepted || employer?.verification_status !== 'verified'} onClick={submitForReview} className="career-hub-action-primary rounded-xl bg-primary-800 px-5 py-3 text-sm font-bold text-white hover:bg-primary-900 disabled:opacity-40">Submit for moderation</button>
        {!policies.length && <p className="self-center text-xs text-amber-700">An administrator must activate a compensation policy before an opportunity can be submitted.</p>}
      </div>
    </CareerHubFrame>
  );
}

function Field({ label, children }) {
  return <label className="block"><span className="mb-2 block text-sm font-bold text-slate-700">{label}</span>{children}</label>;
}

function RequirementList({ items, getName, onRemove }) {
  if (!items.length) return <p className="mt-3 text-xs text-slate-500">No requirements added.</p>;
  return (
    <ul className="mt-3 divide-y divide-slate-100">
      {items.map((item, index) => <li key={index} className="flex flex-wrap items-center justify-between gap-3 py-2 text-xs text-slate-700"><span>{getName(item)} · {item.is_mandatory ? 'Mandatory' : 'Preferred'}</span><button type="button" onClick={() => onRemove(index)} className="font-bold text-red-700 underline">Remove</button></li>)}
    </ul>
  );
}
