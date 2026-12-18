import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import CareerHubFrame from './CareerHubFrame';
import { getCareerHubTaxonomy, getCareerHubEmployerVerificationRequirements, registerCareerHubEmployer } from '../../api/client';

const INITIAL = {
  legal_name: '',
  display_name: '',
  registration_number: '',
  organization_type: '',
  country_code: '',
  region: '',
  city: '',
  website_url: '',
  description: '',
  contact_email: '',
  contact_phone: ''
};

const inputClass = 'w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900';

export default function CareerHubEmployerRegistration() {
  const navigate = useNavigate();
  const [taxonomy, setTaxonomy] = useState({});
  const [verificationRequirements, setVerificationRequirements] = useState(null);
  const [form, setForm] = useState(INITIAL);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getCareerHubTaxonomy().then(data => { if (active) { setTaxonomy(data || {}); setForm(current => ({ ...current, country_code: data?.countries?.[0]?.code || '' })); } })
      .catch(() => { if (active) setError('Organization classifications could not be loaded.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);


  useEffect(() => {
    if (!form.country_code || !form.organization_type) {
      setVerificationRequirements(null);
      return undefined;
    }
    let active = true;
    getCareerHubEmployerVerificationRequirements(form.country_code, form.organization_type)
      .then(data => { if (active) setVerificationRequirements(data || null); })
      .catch(() => { if (active) setVerificationRequirements(null); });
    return () => { active = false; };
  }, [form.country_code, form.organization_type]);

  function update(key, value) {
    setForm(current => ({ ...current, [key]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await registerCareerHubEmployer(form);
      navigate('/career-hub/employer', { replace: true });
    } catch (submitError) {
      setError(submitError?.message || 'Organization registration could not be completed.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <CareerHubFrame audience="employer" title="Organization registration"><p className="text-sm text-slate-500">Loading organization classifications…</p></CareerHubFrame>;

  return (
    <CareerHubFrame audience="employer" title="Register an organization" description="Provide verifiable organization details. An organization must complete verification before publishing opportunities or requesting professional introductions.">
      <form onSubmit={submit} className="career-hub-form max-w-4xl space-y-5">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Legal organization name"><input required maxLength="200" value={form.legal_name} onChange={event => update('legal_name', event.target.value)} className={inputClass} /></Field>
          <Field label="Public display name"><input required maxLength="160" value={form.display_name} onChange={event => update('display_name', event.target.value)} className={inputClass} /></Field>
          <Field label="Organization type">
            <select required value={form.organization_type} onChange={event => update('organization_type', event.target.value)} className={inputClass}>
              <option value="">Select organization type</option>
              {(taxonomy.organization_types || []).map(item => <option key={item.code} value={item.code}>{item.name}</option>)}
            </select>
          </Field>
          <Field label="Registration number or official establishment reference"><input required maxLength="120" placeholder="Enter the number shown in the official register" value={form.registration_number} onChange={event => update('registration_number', event.target.value)} className={inputClass} /></Field>
          <Field label="Country">
            <select required value={form.country_code} onChange={event => update('country_code', event.target.value)} className={inputClass}>
              {(taxonomy.countries || []).map(item => <option key={item.code} value={item.code}>{item.name}</option>)}
            </select>
          </Field>
          <Field label={form.country_code === 'US' ? 'State / territory' : form.country_code === 'AE' ? 'Emirate' : form.country_code === 'IN' ? 'State / union territory' : form.country_code === 'GB' ? 'UK nation' : form.country_code === 'NG' ? 'State' : 'Region / district'}><input required={['US', 'AE'].includes(form.country_code) || (verificationRequirements?.sector_regulators || []).some(item => item.jurisdiction_required)} maxLength="120" value={form.region} onChange={event => update('region', event.target.value)} className={inputClass} /></Field>
          <Field label="City / town"><input maxLength="120" value={form.city} onChange={event => update('city', event.target.value)} className={inputClass} /></Field>
          <Field label="Official website"><input type="url" placeholder="https://" value={form.website_url} onChange={event => update('website_url', event.target.value)} className={inputClass} /></Field>
          <Field label="Recruitment contact email"><input required type="email" maxLength="254" value={form.contact_email} onChange={event => update('contact_email', event.target.value)} className={inputClass} /></Field>
          <Field label="Contact phone"><input maxLength="80" value={form.contact_phone} onChange={event => update('contact_phone', event.target.value)} className={inputClass} /></Field>
        </div>

        {verificationRequirements && (
          <section className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
            <h2 className="text-base font-extrabold text-primary-950">Verification requirements for this country</h2>
            <p className="mt-1 text-sm font-semibold text-slate-700">{verificationRequirements.authority?.authority_name}</p>
            <p className="mt-2 text-xs leading-5 text-slate-600">{verificationRequirements.authority?.access_notes}</p>
            <a href={verificationRequirements.authority?.registry_url} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-bold text-primary-800 underline">Open official registry</a>
            {(verificationRequirements.sector_regulators || []).length === 0 && (
              <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">A searchable sector-regulator source is not configured for this organisation type in this country. Aliver will require documented manual confirmation from the competent authority.</p>
            )}
            {(verificationRequirements.sector_regulators || []).length > 0 && (
              <div className="mt-4 space-y-2">
                <h3 className="text-sm font-extrabold text-slate-800">Relevant sector regulators</h3>
                {verificationRequirements.sector_regulators.map(item => (
                  <div key={item.id} className="rounded-xl border border-slate-200 bg-white p-3">
                    <p className="text-sm font-bold text-slate-800">{item.authority_name}</p>
                    <p className="mt-1 text-xs leading-5 text-slate-600">{item.verification_notes}</p>
                    <a href={item.registry_url} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-bold text-primary-800 underline">Open regulator source</a>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-4 space-y-3">
              {(verificationRequirements.requirements || []).map(item => (
                <div key={item.id} className="rounded-xl bg-white p-3">
                  <p className="text-sm font-bold text-slate-800">{item.requirement_name}{item.is_mandatory ? ' · Required' : ' · Conditional'}</p>
                  <p className="mt-1 text-xs leading-5 text-slate-600">{item.condition_text || item.guidance}</p>
                  <p className="mt-1 text-[11px] font-semibold text-slate-500">Evidence: {item.evidence_document_type.replaceAll('_', ' ')}</p>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs leading-5 text-slate-500">After registration, upload the required evidence in your employer workspace. Aliver will independently check the official registry where authorised access is available; otherwise, an administrator will record a documented manual check.</p>
          </section>
        )}
        <Field label="Organization description"><textarea rows="5" maxLength="4000" value={form.description} onChange={event => update('description', event.target.value)} className={inputClass} /></Field>
        {error && <p className="text-sm font-semibold text-red-700" role="alert">{error}</p>}
        <button type="submit" disabled={saving || !taxonomy.organization_types?.length} className="career-hub-action-primary rounded-xl bg-primary-800 px-5 py-3 text-sm font-bold text-white hover:bg-primary-900 disabled:opacity-50">{saving ? 'Registering…' : 'Register organization'}</button>
      </form>
    </CareerHubFrame>
  );
}

function Field({ label, children }) {
  return <label className="block"><span className="mb-2 block text-sm font-bold text-slate-700">{label}</span>{children}</label>;
}
