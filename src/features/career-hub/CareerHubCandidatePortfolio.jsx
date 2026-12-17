import { useEffect, useMemo, useState } from 'react';
import CareerHubFrame from './CareerHubFrame';
import {
  deleteCareerHubCandidateDocument,
  deleteCareerHubCandidatePortfolioItem,
  finalizeCareerHubCandidateDocumentUpload,
  getCareerHubCandidateDocumentDownload,
  getCareerHubCandidateProfile,
  getCareerHubTaxonomy,
  requestCareerHubCandidateDocumentUpload,
  saveCareerHubCandidatePortfolio
} from '../../api/client';

const EMPTY = {
  disciplines: [],
  qualifications: [],
  credentials: [],
  experience: [],
  skills: [],
  documents: []
};

const inputClass = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900';
const labelClass = 'mb-1.5 block text-xs font-bold text-slate-600';

export default function CareerHubCandidatePortfolio() {
  const [taxonomy, setTaxonomy] = useState({});
  const [portfolio, setPortfolio] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [disciplineForm, setDisciplineForm] = useState({ discipline_id: '', specialisation_id: '', is_primary: false, years_experience: 0 });
  const [qualificationForm, setQualificationForm] = useState({ qualification_id: '', institution_name: '', award_title: '', country_code: '', start_date: '', completion_date: '', is_in_progress: false, result_or_grade: '' });
  const [credentialForm, setCredentialForm] = useState({ credential_id: '', registration_number: '', issuing_country_code: '', issued_at: '', expires_at: '' });
  const [experienceForm, setExperienceForm] = useState({ position_title: '', employer_name: '', discipline_id: '', employment_type_id: '', country_code: taxonomy.countries?.[0]?.code || '', region: '', start_date: '', end_date: '', is_current: false, responsibilities: '', achievements: '' });
  const [skillForm, setSkillForm] = useState({ skill_id: '', proficiency_level: '', years_experience: 0 });
  const [documentForm, setDocumentForm] = useState({ document_type: 'cv', qualification_id: '', credential_id: '' });
  const [selectedFile, setSelectedFile] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.all([getCareerHubTaxonomy(), getCareerHubCandidateProfile()])
      .then(([catalogue, current]) => {
        if (!active) return;
        setTaxonomy(catalogue || {});
        const defaultCountry = catalogue?.countries?.[0]?.code || '';
        const defaultProficiency = catalogue?.skill_proficiency_levels?.[0]?.code || '';
        setQualificationForm(current => ({ ...current, country_code: defaultCountry }));
        setCredentialForm(current => ({ ...current, issuing_country_code: defaultCountry }));
        setExperienceForm(current => ({ ...current, country_code: defaultCountry }));
        setSkillForm(current => ({ ...current, proficiency_level: defaultProficiency }));
        setPortfolio({
          disciplines: current?.disciplines || [],
          qualifications: current?.qualifications || [],
          credentials: current?.credentials || [],
          experience: current?.experience || [],
          skills: current?.skills || [],
          documents: current?.documents || []
        });
      })
      .catch(() => { if (active) setError('Your professional portfolio could not be loaded.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const specialisations = useMemo(
    () => (taxonomy.specialisations || []).filter(item => item.discipline_id === disciplineForm.discipline_id),
    [taxonomy.specialisations, disciplineForm.discipline_id]
  );

  function updateForm(setter, key, value) {
    setter(current => ({ ...current, [key]: value }));
  }

  function addItem(key, item, reset, initial) {
    setPortfolio(current => ({ ...current, [key]: [...current[key], item] }));
    reset(initial);
  }

  async function removeItem(type, key, item, id) {
    setError('');
    try {
      if (id) await deleteCareerHubCandidatePortfolioItem(type, id);
      setPortfolio(current => ({ ...current, [key]: current[key].filter(value => value !== item) }));
      setMessage('Portfolio record removed.');
    } catch (removeError) {
      setError(removeError?.message || 'The portfolio record could not be removed.');
    }
  }

  async function savePortfolio() {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await saveCareerHubCandidatePortfolio({
        disciplines: portfolio.disciplines,
        qualifications: portfolio.qualifications,
        credentials: portfolio.credentials,
        experience: portfolio.experience,
        skills: portfolio.skills
      });
      setMessage('Professional portfolio saved.');
      const current = await getCareerHubCandidateProfile();
      setPortfolio(value => ({
        ...value,
        disciplines: current?.disciplines || [],
        qualifications: current?.qualifications || [],
        credentials: current?.credentials || [],
        experience: current?.experience || [],
        skills: current?.skills || [],
        documents: current?.documents || []
      }));
    } catch (saveError) {
      setError(saveError?.message || 'Your professional portfolio could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  async function uploadDocument(event) {
    event.preventDefault();
    if (!selectedFile) return;
    setUploading(true);
    setError('');
    setMessage('');
    try {
      const requested = await requestCareerHubCandidateDocumentUpload({
        document_type: documentForm.document_type,
        filename: selectedFile.name,
        mime_type: selectedFile.type,
        byte_size: selectedFile.size,
        qualification_id: documentForm.qualification_id || undefined,
        credential_id: documentForm.credential_id || undefined
      });
      const uploadResponse = await fetch(requested.upload.url, {
        method: 'PUT',
        headers: { 'Content-Type': selectedFile.type },
        body: selectedFile
      });
      if (!uploadResponse.ok) throw new Error('The secure document upload did not complete.');
      await finalizeCareerHubCandidateDocumentUpload(requested.document_id);
      const current = await getCareerHubCandidateProfile();
      setPortfolio(value => ({ ...value, documents: current?.documents || [] }));
      setSelectedFile(null);
      event.target.reset();
      setMessage('Document uploaded. It remains private while it awaits review.');
    } catch (uploadError) {
      setError(uploadError?.message || 'The document could not be uploaded.');
    } finally {
      setUploading(false);
    }
  }

  async function downloadDocument(documentId) {
    try {
      const result = await getCareerHubCandidateDocumentDownload(documentId);
      window.location.assign(result.download_url);
    } catch (downloadError) {
      setError(downloadError?.message || 'The document could not be opened.');
    }
  }

  async function removeDocument(documentId) {
    try {
      await deleteCareerHubCandidateDocument(documentId);
      setPortfolio(current => ({ ...current, documents: current.documents.filter(item => item.id !== documentId) }));
      setMessage('Document removed.');
    } catch (deleteError) {
      setError(deleteError?.message || 'The document could not be removed.');
    }
  }

  if (loading) return <CareerHubFrame title="Professional portfolio"><p className="text-sm text-slate-500">Loading portfolio…</p></CareerHubFrame>;

  return (
    <CareerHubFrame title="Professional portfolio" description="Add the areas of science you work in, your qualifications, licences or other credentials, work history and skills. You can also upload documents to support the information you provide.">
      {error && <p className="mb-4 text-sm font-semibold text-red-700" role="alert">{error}</p>}
      {message && <p className="mb-4 text-sm font-semibold text-emerald-700" role="status">{message}</p>}

      <section className="border-b border-slate-200 pb-7">
        <h2 className="text-xl font-extrabold text-primary-950">Scientific disciplines</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-4">
          <select aria-label="Discipline" value={disciplineForm.discipline_id} onChange={event => setDisciplineForm(current => ({ ...current, discipline_id: event.target.value, specialisation_id: '' }))} className={inputClass}>
            <option value="">Select discipline</option>
            {(taxonomy.disciplines || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <select aria-label="Specialisation" value={disciplineForm.specialisation_id} onChange={event => updateForm(setDisciplineForm, 'specialisation_id', event.target.value)} className={inputClass}>
            <option value="">Select specialisation</option>
            {specialisations.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <input aria-label="Years in discipline" type="number" min="0" max="60" step="0.5" value={disciplineForm.years_experience} onChange={event => updateForm(setDisciplineForm, 'years_experience', Number(event.target.value))} className={inputClass} />
          <button type="button" disabled={!disciplineForm.discipline_id} onClick={() => addItem('disciplines', disciplineForm, setDisciplineForm, { discipline_id: '', specialisation_id: '', is_primary: false, years_experience: 0 })} className="rounded-xl bg-primary-800 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40">Add discipline</button>
        </div>
        <label className="mt-3 inline-flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={disciplineForm.is_primary} onChange={event => updateForm(setDisciplineForm, 'is_primary', event.target.checked)} className="h-4 w-4 rounded border-slate-300 text-primary-700" />
          Set as primary discipline
        </label>
        <RecordList items={portfolio.disciplines} render={item => (taxonomy.disciplines || []).find(value => value.id === item.discipline_id)?.name || item.discipline_id} onRemove={item => removeItem('discipline', 'disciplines', item, item.id)} />
      </section>

      <section className="career-hub-form-section border-b border-slate-200 py-7">
        <h2 className="text-xl font-extrabold text-primary-950">Academic and professional qualifications</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <select aria-label="Qualification" value={qualificationForm.qualification_id} onChange={event => updateForm(setQualificationForm, 'qualification_id', event.target.value)} className={inputClass}>
            <option value="">Select qualification</option>
            {(taxonomy.qualifications || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <input aria-label="Institution" placeholder="Institution name" value={qualificationForm.institution_name} onChange={event => updateForm(setQualificationForm, 'institution_name', event.target.value)} className={inputClass} />
          <input aria-label="Award title" placeholder="Exact award title, if applicable" value={qualificationForm.award_title} onChange={event => updateForm(setQualificationForm, 'award_title', event.target.value)} className={inputClass} />
          <select aria-label="Country" value={qualificationForm.country_code} onChange={event => updateForm(setQualificationForm, 'country_code', event.target.value)} className={inputClass}>
            {(taxonomy.countries || []).map(item => <option key={item.code} value={item.code}>{item.name}</option>)}
          </select>
          <input aria-label="Start date" type="date" value={qualificationForm.start_date} onChange={event => updateForm(setQualificationForm, 'start_date', event.target.value)} className={inputClass} />
          <input aria-label="Completion date" type="date" value={qualificationForm.completion_date} onChange={event => updateForm(setQualificationForm, 'completion_date', event.target.value)} className={inputClass} />
          <input aria-label="Grade or result" placeholder="Grade / result" value={qualificationForm.result_or_grade} onChange={event => updateForm(setQualificationForm, 'result_or_grade', event.target.value)} className={inputClass} />
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={qualificationForm.is_in_progress} onChange={event => updateForm(setQualificationForm, 'is_in_progress', event.target.checked)} className="h-4 w-4 rounded border-slate-300 text-primary-700" />
            Currently studying
          </label>
          <button type="button" disabled={!qualificationForm.qualification_id || !qualificationForm.institution_name.trim()} onClick={() => addItem('qualifications', qualificationForm, setQualificationForm, { qualification_id: '', institution_name: '', award_title: '', country_code: taxonomy.countries?.[0]?.code || '', start_date: '', completion_date: '', is_in_progress: false, result_or_grade: '' })} className="rounded-xl bg-primary-800 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40">Add qualification</button>
        </div>
        <RecordList items={portfolio.qualifications} render={item => `${(taxonomy.qualifications || []).find(value => value.id === item.qualification_id)?.name || item.award_title || 'Qualification'} · ${item.institution_name}`} onRemove={item => removeItem('qualification', 'qualifications', item, item.id)} />
      </section>

      <section className="border-b border-slate-200 py-7">
        <h2 className="text-xl font-extrabold text-primary-950">Professional licences and credentials</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <select aria-label="Professional credential" value={credentialForm.credential_id} onChange={event => updateForm(setCredentialForm, 'credential_id', event.target.value)} className={inputClass}>
            <option value="">Select credential</option>
            {(taxonomy.professional_credentials || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <input aria-label="Registration number" placeholder="Registration number" value={credentialForm.registration_number} onChange={event => updateForm(setCredentialForm, 'registration_number', event.target.value)} className={inputClass} />
          <select aria-label="Issuing country" value={credentialForm.issuing_country_code} onChange={event => updateForm(setCredentialForm, 'issuing_country_code', event.target.value)} className={inputClass}>
            {(taxonomy.countries || []).map(item => <option key={item.code} value={item.code}>{item.name}</option>)}
          </select>
          <input aria-label="Issue date" type="date" value={credentialForm.issued_at} onChange={event => updateForm(setCredentialForm, 'issued_at', event.target.value)} className={inputClass} />
          <input aria-label="Expiry date" type="date" value={credentialForm.expires_at} onChange={event => updateForm(setCredentialForm, 'expires_at', event.target.value)} className={inputClass} />
          <button type="button" disabled={!credentialForm.credential_id} onClick={() => addItem('credentials', credentialForm, setCredentialForm, { credential_id: '', registration_number: '', issuing_country_code: taxonomy.countries?.[0]?.code || '', issued_at: '', expires_at: '' })} className="rounded-xl bg-primary-800 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40">Add credential</button>
        </div>
        <RecordList items={portfolio.credentials} render={item => (taxonomy.professional_credentials || []).find(value => value.id === item.credential_id)?.name || item.credential_id} onRemove={item => removeItem('credential', 'credentials', item, item.id)} />
      </section>

      <section className="border-b border-slate-200 py-7">
        <h2 className="text-xl font-extrabold text-primary-950">Work experience</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <input aria-label="Position title" placeholder="Position title" value={experienceForm.position_title} onChange={event => updateForm(setExperienceForm, 'position_title', event.target.value)} className={inputClass} />
          <input aria-label="Employer name" placeholder="Organization / employer" value={experienceForm.employer_name} onChange={event => updateForm(setExperienceForm, 'employer_name', event.target.value)} className={inputClass} />
          <select aria-label="Discipline" value={experienceForm.discipline_id} onChange={event => updateForm(setExperienceForm, 'discipline_id', event.target.value)} className={inputClass}>
            <option value="">Related discipline</option>
            {(taxonomy.disciplines || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <select aria-label="Employment type" value={experienceForm.employment_type_id} onChange={event => updateForm(setExperienceForm, 'employment_type_id', event.target.value)} className={inputClass}>
            <option value="">Employment type</option>
            {(taxonomy.employment_types || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <select aria-label="Country" value={experienceForm.country_code} onChange={event => updateForm(setExperienceForm, 'country_code', event.target.value)} className={inputClass}>
            {(taxonomy.countries || []).map(item => <option key={item.code} value={item.code}>{item.name}</option>)}
          </select>
          <input aria-label="Region" placeholder="Region / district" value={experienceForm.region} onChange={event => updateForm(setExperienceForm, 'region', event.target.value)} className={inputClass} />
          <input aria-label="Start date" type="date" value={experienceForm.start_date} onChange={event => updateForm(setExperienceForm, 'start_date', event.target.value)} className={inputClass} />
          <input aria-label="End date" type="date" value={experienceForm.end_date} onChange={event => updateForm(setExperienceForm, 'end_date', event.target.value)} className={inputClass} />
          <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={experienceForm.is_current} onChange={event => updateForm(setExperienceForm, 'is_current', event.target.checked)} className="h-4 w-4 rounded border-slate-300 text-primary-700" />Current role</label>
          <textarea aria-label="Responsibilities" placeholder="Responsibilities" rows="3" value={experienceForm.responsibilities} onChange={event => updateForm(setExperienceForm, 'responsibilities', event.target.value)} className={inputClass} />
          <textarea aria-label="Achievements" placeholder="Achievements" rows="3" value={experienceForm.achievements} onChange={event => updateForm(setExperienceForm, 'achievements', event.target.value)} className={inputClass} />
          <button type="button" disabled={!experienceForm.position_title.trim() || !experienceForm.employer_name.trim() || !experienceForm.start_date || !experienceForm.responsibilities.trim()} onClick={() => addItem('experience', experienceForm, setExperienceForm, { position_title: '', employer_name: '', discipline_id: '', employment_type_id: '', country_code: 'UG', region: '', start_date: '', end_date: '', is_current: false, responsibilities: '', achievements: '' })} className="rounded-xl bg-primary-800 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40">Add experience</button>
        </div>
        <RecordList items={portfolio.experience} render={item => `${item.position_title} · ${item.employer_name}`} onRemove={item => removeItem('experience', 'experience', item, item.id)} />
      </section>

      <section className="border-b border-slate-200 py-7">
        <h2 className="text-xl font-extrabold text-primary-950">Skills and competencies</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-4">
          <select aria-label="Skill" value={skillForm.skill_id} onChange={event => updateForm(setSkillForm, 'skill_id', event.target.value)} className={inputClass}>
            <option value="">Select skill</option>
            {(taxonomy.skills || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <select aria-label="Proficiency" value={skillForm.proficiency_level} onChange={event => updateForm(setSkillForm, 'proficiency_level', event.target.value)} className={inputClass}>
            {(taxonomy.skill_proficiency_levels || []).map(level => <option key={level.code} value={level.code}>{level.name}</option>)}
          </select>
          <input aria-label="Years using skill" type="number" min="0" max="60" step="0.5" value={skillForm.years_experience} onChange={event => updateForm(setSkillForm, 'years_experience', Number(event.target.value))} className={inputClass} />
          <button type="button" disabled={!skillForm.skill_id || portfolio.skills.some(item => item.skill_id === skillForm.skill_id)} onClick={() => addItem('skills', skillForm, setSkillForm, { skill_id: '', proficiency_level: taxonomy.skill_proficiency_levels?.[0]?.code || '', years_experience: 0 })} className="rounded-xl bg-primary-800 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40">Add skill</button>
        </div>
        <RecordList items={portfolio.skills} render={item => `${(taxonomy.skills || []).find(value => value.id === item.skill_id)?.name || item.skill_id} · ${item.proficiency_level}`} onRemove={item => removeItem('skill', 'skills', item, item.skill_id)} />
      </section>

      <section className="border-b border-slate-200 py-7">
        <h2 className="text-xl font-extrabold text-primary-950">Confidential documents</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">Documents are stored privately. Upload validation is performed by the backend; files remain pending until reviewed. Approval requires an administrator's explicit clean-scan attestation.</p>
        <form onSubmit={uploadDocument} className="career-hub-form mt-4 grid gap-3 md:grid-cols-4">
          <select aria-label="Document type" value={documentForm.document_type} onChange={event => setDocumentForm(current => ({ ...current, document_type: event.target.value }))} className={inputClass}>
            <option value="cv">Curriculum vitae</option>
            <option value="qualification_evidence">Qualification evidence</option>
            <option value="credential_evidence">Credential evidence</option>
            <option value="supporting_document">Supporting document</option>
          </select>
          <select aria-label="Linked qualification" value={documentForm.qualification_id} onChange={event => setDocumentForm(current => ({ ...current, qualification_id: event.target.value }))} className={inputClass}>
            <option value="">No linked qualification</option>
            {portfolio.qualifications.map(item => <option key={item.id} value={item.id}>{item.award_title || (taxonomy.qualifications || []).find(value => value.id === item.qualification_id)?.name || 'Qualification'}</option>)}
          </select>
          <select aria-label="Linked credential" value={documentForm.credential_id} onChange={event => setDocumentForm(current => ({ ...current, credential_id: event.target.value }))} className={inputClass}>
            <option value="">No linked credential</option>
            {portfolio.credentials.map(item => <option key={item.id} value={item.id}>{(taxonomy.professional_credentials || []).find(value => value.id === item.credential_id)?.name || 'Credential'}</option>)}
          </select>
          <input aria-label="Choose document" type="file" accept=".pdf,.docx,.jpg,.jpeg,.png" onChange={event => setSelectedFile(event.target.files?.[0] || null)} className="min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700" />
          <button type="submit" disabled={!selectedFile || uploading} className="career-hub-action-primary rounded-xl bg-primary-800 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40 md:col-span-4 md:w-fit">{uploading ? 'Uploading…' : 'Upload private document'}</button>
        </form>
        <div className="mt-5 divide-y divide-slate-100">
          {portfolio.documents.map(item => (
            <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="text-sm font-bold text-slate-800">{item.original_filename}</p>
                <p className="mt-1 text-xs text-slate-500">{item.document_type.replaceAll('_', ' ')} · {item.status.replaceAll('_', ' ')} · {item.scan_status?.replaceAll('_', ' ')}</p>
              </div>
              <div className="flex gap-2">
                {['uploaded','approved'].includes(item.status) && <button type="button" onClick={() => downloadDocument(item.id)} className="text-xs font-bold text-primary-800 underline">Download</button>}
                {item.status !== 'approved' && <button type="button" onClick={() => removeDocument(item.id)} className="text-xs font-bold text-red-700 underline">Remove</button>}
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-4 pt-6">
        <button type="button" disabled={saving} onClick={savePortfolio} className="career-hub-action-primary rounded-xl bg-primary-800 px-5 py-3 text-sm font-bold text-white hover:bg-primary-900 disabled:opacity-50">{saving ? 'Saving…' : 'Save professional portfolio'}</button>
        <span className="text-xs text-slate-500">Existing verified records are preserved unless you remove them.</span>
      </div>
    </CareerHubFrame>
  );
}

function RecordList({ items, render, onRemove }) {
  if (!items.length) return <p className="mt-4 text-xs text-slate-500">No records added yet.</p>;
  return (
    <ul className="mt-4 divide-y divide-slate-100">
      {items.map((item, index) => (
        <li key={item.id || item.skill_id || index} className="flex items-center justify-between gap-3 py-3">
          <span className="text-sm text-slate-700">{render(item)}</span>
          <button type="button" onClick={() => onRemove(item)} className="text-xs font-bold text-red-700 underline">Remove</button>
        </li>
      ))}
    </ul>
  );
}
