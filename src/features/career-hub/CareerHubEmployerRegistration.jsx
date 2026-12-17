import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import CareerHubFrame from './CareerHubFrame';
import { getCareerHubTaxonomy, registerCareerHubEmployer } from '../../api/client';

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
          <Field label="Registration number"><input maxLength="120" value={form.registration_number} onChange={event => update('registration_number', event.target.value)} className={inputClass} /></Field>
          <Field label="Country">
            <select required value={form.country_code} onChange={event => update('country_code', event.target.value)} className={inputClass}>
              {(taxonomy.countries || []).map(item => <option key={item.code} value={item.code}>{item.name}</option>)}
            </select>
          </Field>
          <Field label="Region / district"><input maxLength="120" value={form.region} onChange={event => update('region', event.target.value)} className={inputClass} /></Field>
          <Field label="City / town"><input maxLength="120" value={form.city} onChange={event => update('city', event.target.value)} className={inputClass} /></Field>
          <Field label="Official website"><input type="url" placeholder="https://" value={form.website_url} onChange={event => update('website_url', event.target.value)} className={inputClass} /></Field>
          <Field label="Recruitment contact email"><input required type="email" maxLength="254" value={form.contact_email} onChange={event => update('contact_email', event.target.value)} className={inputClass} /></Field>
          <Field label="Contact phone"><input maxLength="80" value={form.contact_phone} onChange={event => update('contact_phone', event.target.value)} className={inputClass} /></Field>
        </div>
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
