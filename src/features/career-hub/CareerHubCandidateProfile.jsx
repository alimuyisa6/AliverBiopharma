import { useEffect, useMemo, useState } from 'react';
import CareerHubFrame from './CareerHubFrame';
import {
  acceptCareerHubTerms,
  getCareerHubCandidateProfile,
  getCareerHubPublicInformation,
  getCareerHubTaxonomy,
  saveCareerHubCandidateProfile,
  submitCareerHubCandidateProfile
} from '../../api/client';

const INITIAL_PROFILE = {
  professional_title: '',
  professional_summary: '',
  years_experience: 0,
  country_code: '',
  region: '',
  city: '',
  location_visibility: 'employers_after_consent',
  profile_visibility: 'private',
  allow_match_processing: false,
  allow_employer_discovery: false,
  allow_introduction_requests: false
};

const INITIAL_PREFERENCES = {
  preferred_country_codes: [],
  preferred_regions: [],
  willing_to_relocate: false,
  available_from: '',
  notice_period_days: '',
  preferred_hours_per_week: '',
  additional_preferences: '',
  employment_type_ids: [],
  work_arrangement_ids: []
};

const INITIAL_COMPENSATION = {
  minimum_acceptable: '',
  preferred_amount: '',
  maximum_expected: '',
  currency_code: '',
  compensation_period_id: '',
  pay_basis: '',
  is_negotiable: false,
  benefits_flexible: true
};

export default function CareerHubCandidateProfile() {
  const [taxonomy, setTaxonomy] = useState({});
  const [profile, setProfile] = useState(INITIAL_PROFILE);
  const [preferences, setPreferences] = useState(INITIAL_PREFERENCES);
  const [compensation, setCompensation] = useState(INITIAL_COMPENSATION);
  const [information, setInformation] = useState({ terms: null });
  const [consentVersions, setConsentVersions] = useState({});
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      getCareerHubTaxonomy(),
      getCareerHubCandidateProfile(),
      getCareerHubPublicInformation()
    ]).then(([catalogue, current, publicInfo]) => {
      if (!active) return;
      setTaxonomy(catalogue || {});
      const defaultCountry = catalogue?.countries?.[0]?.code || '';
      const defaultCurrency = catalogue?.currencies?.[0]?.code || '';
      const defaultPayBasis = catalogue?.pay_bases?.[0]?.code || '';
      setInformation(publicInfo || { terms: null });
      setProfile({ ...INITIAL_PROFILE, country_code: defaultCountry, ...(current?.profile || {}) });
      setPreferences({
        ...INITIAL_PREFERENCES,
        preferred_country_codes: current?.preferences?.preferred_country_codes || (defaultCountry ? [defaultCountry] : []),
        ...(current?.preferences || {}),
        employment_type_ids: (current?.employment_types || []).map(item => item.id),
        work_arrangement_ids: (current?.work_arrangements || []).map(item => item.id)
      });
      setCompensation({ ...INITIAL_COMPENSATION, currency_code: defaultCurrency, pay_basis: defaultPayBasis, ...(current?.compensation || {}) });
      const versions = Object.fromEntries((catalogue?.consent_policies || []).map(policy => [policy.policy_key, policy.version]));
      setConsentVersions(versions);
      setTermsAccepted(Boolean(publicInfo?.terms && current?.terms_accepted));
    }).catch(() => {
      if (active) setError('Your profile information could not be loaded.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const periods = taxonomy.compensation_periods || [];
  const currencies = taxonomy.currencies || [];
  const consents = taxonomy.consent_policies || [];
  const completeness = useMemo(() => profile.completeness_score ?? 0, [profile.completeness_score]);

  function updateProfile(key, value) {
    setProfile(current => {
      const next = { ...current, [key]: value };
      if (key === 'allow_employer_discovery') {
        next.profile_visibility = value ? 'discoverable' : 'private';
      }
      return next;
    });
  }

  function updatePreferences(key, value) {
    setPreferences(current => ({ ...current, [key]: value }));
  }

  function updateCompensation(key, value) {
    setCompensation(current => ({ ...current, [key]: value }));
  }

  function toggleArrayValue(key, value) {
    updatePreferences(key, preferences[key].includes(value)
      ? preferences[key].filter(item => item !== value)
      : [...preferences[key], value]);
  }

  async function handleSave(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await saveCareerHubCandidateProfile({
        profile,
        preferences,
        compensation: compensation.minimum_acceptable ? compensation : null,
        consent_versions: consentVersions
      });
      setMessage('Your profile has been saved.');
    } catch (saveError) {
      setError(saveError?.message || 'Your profile could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  async function handleTermsAcceptance() {
    if (!information.terms?.id) return;
    setSaving(true);
    setError('');
    try {
      await acceptCareerHubTerms(information.terms.id);
      setTermsAccepted(true);
      setMessage('Current Terms and conditions accepted.');
    } catch (acceptError) {
      setError(acceptError?.message || 'Terms acceptance could not be recorded.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit() {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const result = await submitCareerHubCandidateProfile();
      if (!result?.success) {
        setMessage(result?.reason === 'current_service_terms_acceptance_required'
          ? 'Accept the current Terms and conditions before submitting your profile.'
          : 'Complete the required profile information and consent acknowledgements before submitting.');
      } else {
        setMessage('Your profile is now with the Career Hub team for review.');
      }
    } catch (submitError) {
      setError(submitError?.message || 'Profile submission could not be completed.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <CareerHubFrame title="Professional profile"><p className="text-sm text-muted">Loading profile…</p></CareerHubFrame>;

  return (
    <CareerHubFrame title="Professional profile" description="Update your profile and work preferences. Your salary expectations stay private." audience="candidate">
      <form onSubmit={handleSave} className="career-hub-form space-y-9">
        <section className="grid gap-5 md:grid-cols-2">
          <div>
            <label className="mb-2 block text-sm font-bold text-foreground" htmlFor="professional-title">Professional title</label>
            <input id="professional-title" maxLength={160} value={profile.professional_title || ''} onChange={event => updateProfile('professional_title', event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-primary-950 outline-none focus:border-primary-600 focus:ring-2 focus:ring-primary-100" />
          </div>
          <div>
            <label className="mb-2 block text-sm font-bold text-foreground" htmlFor="years-experience">Years of experience</label>
            <input id="years-experience" type="number" min="0" max="60" step="0.5" value={profile.years_experience ?? 0} onChange={event => updateProfile('years_experience', Number(event.target.value))} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-primary-950 outline-none focus:border-primary-600 focus:ring-2 focus:ring-primary-100" />
          </div>
          <div className="md:col-span-2">
            <label className="mb-2 block text-sm font-bold text-foreground" htmlFor="professional-summary">Professional summary</label>
            <textarea id="professional-summary" rows="5" maxLength={4000} value={profile.professional_summary || ''} onChange={event => updateProfile('professional_summary', event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm leading-6 text-primary-950 outline-none focus:border-primary-600 focus:ring-2 focus:ring-primary-100" />
          </div>
          <div>
            <label className="mb-2 block text-sm font-bold text-foreground" htmlFor="country-code">Country</label>
            <select id="country-code" value={profile.country_code || 'UG'} onChange={event => updateProfile('country_code', event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-primary-950">
              {(taxonomy.countries || []).map(item => <option key={item.code} value={item.code}>{item.name}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-2 block text-sm font-bold text-foreground" htmlFor="region">Region / district</label>
            <input id="region" maxLength={120} value={profile.region || ''} onChange={event => updateProfile('region', event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-primary-950" />
          </div>
          <div>
            <label className="mb-2 block text-sm font-bold text-foreground" htmlFor="city">City / town</label>
            <input id="city" maxLength={120} value={profile.city || ''} onChange={event => updateProfile('city', event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-primary-950" />
          </div>
          <div>
            <label className="mb-2 block text-sm font-bold text-foreground" htmlFor="location-visibility">Location visibility</label>
            <select id="location-visibility" value={profile.location_visibility || 'employers_after_consent'} onChange={event => updateProfile('location_visibility', event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-primary-950">
              <option value="employers_after_consent">Only after introduction consent</option>
              <option value="private">Private</option>
            </select>
          </div>
        </section>

        <section className="career-hub-form-section border-t border-border pt-7">
          <h2 className="text-xl font-extrabold text-primary-950">Work preferences</h2>
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-bold text-foreground" htmlFor="available-from">Available from</label>
              <input id="available-from" type="date" value={preferences.available_from || ''} onChange={event => updatePreferences('available_from', event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-primary-950" />
            </div>
            <div>
              <label className="mb-2 block text-sm font-bold text-foreground" htmlFor="notice-period">Notice period (days)</label>
              <input id="notice-period" type="number" min="0" max="365" value={preferences.notice_period_days ?? ''} onChange={event => updatePreferences('notice_period_days', event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-primary-950" />
            </div>
            <div>
              <label className="mb-2 block text-sm font-bold text-foreground" htmlFor="hours-per-week">Preferred hours per week</label>
              <input id="hours-per-week" type="number" min="1" max="168" value={preferences.preferred_hours_per_week ?? ''} onChange={event => updatePreferences('preferred_hours_per_week', event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-primary-950" />
            </div>
            <label className="flex items-center gap-3 text-sm font-medium text-foreground">
              <input type="checkbox" checked={Boolean(preferences.willing_to_relocate)} onChange={event => updatePreferences('willing_to_relocate', event.target.checked)} className="h-4 w-4 rounded border-slate-300 text-primary-700 focus:ring-primary-600" />
              Willing to relocate
            </label>
          </div>
          <fieldset className="mt-6">
            <legend className="mb-3 text-sm font-bold text-foreground">Preferred work locations</legend>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {(taxonomy.countries || []).map(item => (
                <label key={item.code} className="flex items-center gap-3 text-sm text-foreground">
                  <input type="checkbox" checked={preferences.preferred_country_codes.includes(item.code)} onChange={() => toggleArrayValue('preferred_country_codes', item.code)} className="h-4 w-4 rounded border-slate-300 text-primary-700" />
                  {item.name}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="mt-6 grid gap-6 md:grid-cols-2">
            <fieldset>
              <legend className="mb-3 text-sm font-bold text-foreground">Employment types</legend>
              <div className="grid gap-2">
                {(taxonomy.employment_types || []).map(item => (
                  <label key={item.id} className="flex items-center gap-3 text-sm text-foreground">
                    <input type="checkbox" checked={preferences.employment_type_ids.includes(item.id)} onChange={() => toggleArrayValue('employment_type_ids', item.id)} className="h-4 w-4 rounded border-slate-300 text-primary-700" />
                    {item.name}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="mb-3 text-sm font-bold text-foreground">Work arrangements</legend>
              <div className="grid gap-2">
                {(taxonomy.work_arrangements || []).map(item => (
                  <label key={item.id} className="flex items-center gap-3 text-sm text-foreground">
                    <input type="checkbox" checked={preferences.work_arrangement_ids.includes(item.id)} onChange={() => toggleArrayValue('work_arrangement_ids', item.id)} className="h-4 w-4 rounded border-slate-300 text-primary-700" />
                    {item.name}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
          <div className="mt-5">
            <label className="mb-2 block text-sm font-bold text-foreground" htmlFor="additional-preferences">Additional preferences</label>
            <textarea id="additional-preferences" rows="3" maxLength={2000} value={preferences.additional_preferences || ''} onChange={event => updatePreferences('additional_preferences', event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-primary-950" />
          </div>
        </section>

        <section className="border-t border-border pt-7">
          <h2 className="text-xl font-extrabold text-primary-950">Salary expectations</h2>
          <p className="mt-2 text-sm leading-6 text-muted">We use these figures to check salary fit. Employers cannot see your exact amounts.</p>
          <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ['minimum_acceptable', 'Minimum acceptable'],
              ['preferred_amount', 'Preferred amount'],
              ['maximum_expected', 'Maximum expected']
            ].map(([key, label]) => (
              <div key={key}>
                <label className="mb-2 block text-sm font-bold text-foreground" htmlFor={key}>{label}</label>
                <input id={key} type="number" min="1" step="0.01" value={compensation[key] ?? ''} onChange={event => updateCompensation(key, event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-primary-950" />
              </div>
            ))}
            <div>
              <label className="mb-2 block text-sm font-bold text-foreground" htmlFor="currency-code">Currency</label>
              <select id="currency-code" value={compensation.currency_code} onChange={event => updateCompensation('currency_code', event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-primary-950">
                {currencies.map(item => <option key={item.code} value={item.code}>{item.code} — {item.name}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-2 block text-sm font-bold text-foreground" htmlFor="compensation-period">Payment period</label>
              <select id="compensation-period" value={compensation.compensation_period_id || ''} onChange={event => updateCompensation('compensation_period_id', event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-primary-950">
                <option value="">Select period</option>
                {periods.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-2 block text-sm font-bold text-foreground" htmlFor="pay-basis">Amount basis</label>
              <select id="pay-basis" value={compensation.pay_basis} onChange={event => updateCompensation('pay_basis', event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-primary-950">
                {(taxonomy.pay_bases || []).map(item => <option key={item.code} value={item.code}>{item.name}</option>)}
              </select>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-6">
            <label className="flex items-center gap-3 text-sm text-foreground">
              <input type="checkbox" checked={Boolean(compensation.is_negotiable)} onChange={event => updateCompensation('is_negotiable', event.target.checked)} className="h-4 w-4 rounded border-slate-300 text-primary-700" />
              Compensation is negotiable
            </label>
            <label className="flex items-center gap-3 text-sm text-foreground">
              <input type="checkbox" checked={Boolean(compensation.benefits_flexible)} onChange={event => updateCompensation('benefits_flexible', event.target.checked)} className="h-4 w-4 rounded border-slate-300 text-primary-700" />
              Open to suitable benefits
            </label>
          </div>
        </section>

        <section className="border-t border-border pt-7">
          <h2 className="text-xl font-extrabold text-primary-950">Privacy and matching consent</h2>
          <div className="mt-4 grid gap-4">
            {[
              ['allow_match_processing', 'Help us find suitable matches', 'We compare your profile with available jobs.'],
              ['allow_employer_discovery', 'Let employers find your profile', 'Verified employers can see limited details without your name.'],
              ['allow_introduction_requests', 'Allow employers to contact you', 'Verified employers can request an introduction. We share your details only if you agree.']
            ].map(([key, label, detail]) => (
              <label key={key} className="flex items-start gap-3 border-b border-slate-100 pb-4">
                <input type="checkbox" checked={Boolean(profile[key])} onChange={event => updateProfile(key, event.target.checked)} className="mt-1 h-4 w-4 rounded border-slate-300 text-primary-700" />
                <span><span className="block text-sm font-bold text-foreground">{label}</span><span className="mt-1 block text-sm leading-6 text-muted">{detail}</span></span>
              </label>
            ))}
          </div>
          <div className="mt-5 space-y-3">
            {consents.map(item => (
              <p key={item.policy_key} className="text-xs leading-5 text-muted">{item.title} · version {item.version}</p>
            ))}
          </div>
        </section>

        {information.terms && (
          <section className="border-t border-border pt-7">
            <h2 className="text-xl font-extrabold text-primary-950">Terms and conditions</h2>
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-bold text-primary-800">{information.terms.title} · version {information.terms.version}</summary>
              <pre className="mt-4 whitespace-pre-wrap font-sans text-sm leading-7 text-muted">{information.terms.policy_text}</pre>
            </details>
            <button type="button" disabled={saving || termsAccepted} onClick={handleTermsAcceptance} className="mt-4 rounded-xl border border-primary-700 px-4 py-3 text-sm font-bold text-primary-900 disabled:cursor-not-allowed disabled:opacity-50">
              {termsAccepted ? 'Terms accepted' : 'Accept current terms'}
            </button>
          </section>
        )}

        {error && <p className="text-sm font-semibold text-red-700" role="alert">{error}</p>}
        {message && <p className="text-sm font-semibold text-emerald-700" role="status">{message}</p>}
        <div className="flex flex-wrap gap-3 border-t border-border pt-6">
          <button type="submit" disabled={saving} className="career-hub-action-primary rounded-xl bg-primary-800 px-5 py-3 text-sm font-bold text-white transition hover:bg-primary-900 disabled:opacity-50">{saving ? 'Saving…' : 'Save profile'}</button>
          <button type="button" disabled={saving || !termsAccepted} onClick={handleSubmit} className="career-hub-action-primary rounded-xl border border-primary-700 px-5 py-3 text-sm font-bold text-primary-900 transition hover:bg-primary-50 disabled:cursor-not-allowed disabled:opacity-50">Submit for review</button>
          <span className="self-center text-xs text-muted">Profile complete: {completeness}%</span>
        </div>
      </form>
    </CareerHubFrame>
  );
}
