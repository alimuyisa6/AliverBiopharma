import { useEffect, useState } from 'react';
import CareerHubFrame from './CareerHubFrame';
import { getCareerHubOpportunities, getCareerHubTaxonomy } from '../../api/client';

export default function CareerHubOpportunities() {
  const [taxonomy, setTaxonomy] = useState({});
  const [filters, setFilters] = useState({ discipline_id: '', employment_type_id: '', country_code: '', search: '' });
  const [opportunities, setOpportunities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load(nextFilters = filters) {
    setLoading(true);
    setError('');
    try {
      const result = await getCareerHubOpportunities(Object.fromEntries(Object.entries(nextFilters).filter(([, value]) => value)));
      setOpportunities(result?.opportunities || []);
    } catch {
      setError('Published opportunities are temporarily unavailable.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.all([getCareerHubTaxonomy(), getCareerHubOpportunities()])
      .then(([catalogue, result]) => {
        if (!active) return;
        setTaxonomy(catalogue || {});
        setOpportunities(result?.opportunities || []);
      })
      .catch(() => { if (active) setError('Published opportunities are temporarily unavailable.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  function update(key, value) {
    setFilters(current => ({ ...current, [key]: value }));
  }

  return (
    <CareerHubFrame title="Scientific opportunities" description="Explore current openings from organizations that have completed verification. Each role is reviewed before it appears here.">
      <form onSubmit={event => { event.preventDefault(); load(); }} className="grid gap-4 border-b border-slate-200 pb-6 md:grid-cols-2 lg:grid-cols-4">
        <input aria-label="Search opportunities" placeholder="Search roles or organizations" value={filters.search} onChange={event => update('search', event.target.value)} className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900" />
        <select aria-label="Scientific discipline" value={filters.discipline_id} onChange={event => update('discipline_id', event.target.value)} className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900">
          <option value="">All scientific disciplines</option>
          {(taxonomy.disciplines || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <select aria-label="Employment type" value={filters.employment_type_id} onChange={event => update('employment_type_id', event.target.value)} className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900">
          <option value="">All employment types</option>
          {(taxonomy.employment_types || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <select aria-label="Country" value={filters.country_code} onChange={event => update('country_code', event.target.value)} className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900">
          <option value="">All locations</option>
          {(taxonomy.countries || []).map(item => <option key={item.code} value={item.code}>{item.name}</option>)}
        </select>
        <div className="md:col-span-2 lg:col-span-4">
          <button type="submit" className="career-hub-action-primary rounded-xl bg-primary-800 px-5 py-3 text-sm font-bold text-white hover:bg-primary-900">Apply filters</button>
        </div>
      </form>
      {error && <p className="mt-5 text-sm font-semibold text-red-700" role="alert">{error}</p>}
      {loading && <p className="mt-5 text-sm text-slate-500">Loading published opportunities…</p>}
      {!loading && !error && opportunities.length === 0 && <p className="mt-6 border-l-4 border-primary-600 bg-primary-50 px-5 py-4 text-sm leading-6 text-slate-700">We couldn't find any current openings matching those filters. Try widening your search.</p>}
      <div className="divide-y divide-slate-200">
        {opportunities.map(item => (
          <article key={item.id} className="career-hub-record-card grid gap-3 py-6 sm:grid-cols-[1fr_auto]">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-primary-700">{item.employer_name}</p>
              <h2 className="mt-1 text-xl font-extrabold text-primary-950">{item.title}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">{item.summary}</p>
              <p className="mt-3 text-xs text-slate-500">{[item.region, item.city, item.country_code].filter(Boolean).join(' · ')}</p>
            </div>
            <div className="sm:text-right">
              {item.compensation && <p className="text-sm font-bold text-slate-800">{item.compensation.currency_code} {Number(item.compensation.minimum_amount).toLocaleString()}–{Number(item.compensation.maximum_amount).toLocaleString()}</p>}
              <p className="mt-1 text-xs text-slate-500">{item.compensation?.amount_basis || 'Compensation details'}</p>
              <p className="mt-3 text-xs text-slate-500">{item.application_deadline ? `Closes ${new Date(item.application_deadline).toLocaleDateString()}` : 'Open until filled'}</p>
            </div>
          </article>
        ))}
      </div>
    </CareerHubFrame>
  );
}
