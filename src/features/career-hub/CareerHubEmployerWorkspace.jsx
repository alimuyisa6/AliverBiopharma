import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import CareerHubFrame from './CareerHubFrame';
import {
  acceptCareerHubEmployerTerms,
  getCareerHubEmployerWorkspace,
  getCareerHubPublicInformation,
  getCareerHubEmployerDocumentDownload,
  requestCareerHubEmployerDocumentUpload,
  finalizeCareerHubEmployerDocumentUpload
} from '../../api/client';

export default function CareerHubEmployerWorkspace() {
  const [workspace, setWorkspace] = useState({ employers: [], opportunities: [] });
  const [terms, setTerms] = useState(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function load() {
    const [current, information] = await Promise.all([
      getCareerHubEmployerWorkspace(),
      getCareerHubPublicInformation()
    ]);
    setWorkspace(current || { employers: [], opportunities: [] });
    setTerms(information?.terms || null);
  }

  useEffect(() => {
    let active = true;
    Promise.all([getCareerHubEmployerWorkspace(), getCareerHubPublicInformation()])
      .then(([current, information]) => {
        if (!active) return;
        setWorkspace(current || { employers: [], opportunities: [] });
        setTerms(information?.terms || null);
      })
      .catch(() => { if (active) setError('The employer workspace is temporarily unavailable.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function acceptTerms(employerId) {
    setWorking(employerId);
    setError('');
    try {
      await acceptCareerHubEmployerTerms(terms.id, employerId);
      await load();
      setMessage('Current Career Hub terms accepted for this organization.');
    } catch (actionError) {
      setError(actionError?.message || 'Terms acceptance could not be recorded.');
    } finally {
      setWorking('');
    }
  }

  async function uploadDocument(employerId, file, documentType) {
    if (!file) return;
    setWorking(employerId);
    setError('');
    setMessage('');
    try {
      const requested = await requestCareerHubEmployerDocumentUpload({
        employer_id: employerId,
        document_type: documentType,
        filename: file.name,
        mime_type: file.type,
        byte_size: file.size
      });
      const response = await fetch(requested.upload.url, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file
      });
      if (!response.ok) throw new Error('The secure document upload did not complete.');
      await finalizeCareerHubEmployerDocumentUpload(requested.document_id);
      await load();
      setMessage('Verification document uploaded and awaiting review.');
    } catch (uploadError) {
      setError(uploadError?.message || 'The verification document could not be uploaded.');
    } finally {
      setWorking('');
    }
  }

  async function downloadDocument(documentId) {
    try {
      const result = await getCareerHubEmployerDocumentDownload(documentId);
      window.location.assign(result.download_url);
    } catch (downloadError) {
      setError(downloadError?.message || 'The document could not be downloaded.');
    }
  }

  if (loading) return <CareerHubFrame audience="employer" title="Employer workspace"><p className="text-sm text-slate-500">Loading organizations…</p></CareerHubFrame>;

  return (
    <CareerHubFrame audience="employer" title="Employer workspace" description="Keep your organization details and verification documents up to date, then manage the roles you want to advertise. Opportunities can be published only after the organization has been verified and the role reviewed.">
      {error && <p className="mb-4 text-sm font-semibold text-red-700" role="alert">{error}</p>}
      {message && <p className="mb-4 text-sm font-semibold text-emerald-700" role="status">{message}</p>}
      <div className="mb-7 flex flex-wrap gap-3">
        <Link to="/career-hub/employer/register" className="career-hub-action-primary rounded-xl bg-primary-800 px-4 py-3 text-sm font-bold text-white no-underline hover:bg-primary-900">Register organization</Link>
        <Link to="/career-hub/employer/opportunities/new" className="rounded-xl border border-primary-700 px-4 py-3 text-sm font-bold text-primary-900 no-underline hover:bg-primary-50">Create opportunity</Link>
        <Link to="/career-hub/employer/introductions" className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-bold text-slate-700 no-underline hover:bg-slate-50">Introduction requests</Link>
      </div>
      {workspace.employers.length === 0 && <p className="border-l-4 border-primary-600 bg-primary-50 px-5 py-4 text-sm leading-6 text-slate-700">There is no organization linked to your account yet. Register your organization to start the verification process.</p>}
      <div className="space-y-10">
        {workspace.employers.map(employer => (
          <section key={employer.id} className="career-hub-employer-card border-t border-slate-200 pt-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-primary-700">{employer.organization_type?.replaceAll('_', ' ')}</p>
                <h2 className="mt-1 text-xl font-extrabold text-primary-950">{employer.display_name}</h2>
                <p className="mt-1 text-sm text-slate-500">{employer.legal_name} · {employer.country_code}</p>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold capitalize text-slate-700">{employer.verification_status.replaceAll('_', ' ')}</span>
            </div>
            {!employer.terms_accepted && terms && (
              <div className="mt-5 border-l-4 border-amber-500 bg-amber-50 px-4 py-4">
                <p className="text-sm leading-6 text-amber-950">Accept the current Career Hub terms for this organization before submitting opportunities.</p>
                <button type="button" disabled={working === employer.id} onClick={() => acceptTerms(employer.id)} className="mt-3 rounded-lg bg-primary-800 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">Accept current terms</button>
              </div>
            )}
            {employer.verification_status !== 'verified' && (
              <div className="mt-5">
                <h3 className="text-sm font-extrabold text-slate-800">Verification documents</h3>
                <div className="mt-3 flex flex-wrap gap-3">
                  <DocumentUpload employerId={employer.id} working={working === employer.id} onUpload={uploadDocument} />
                </div>
                <div className="mt-3 divide-y divide-slate-100">
                  {(employer.documents || []).map(document => (
                    <div key={document.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div>
                        <p className="text-sm font-semibold text-slate-800">{document.original_filename}</p>
                        <p className="mt-1 text-xs text-slate-500">{document.document_type.replaceAll('_', ' ')} · {document.status.replaceAll('_', ' ')} · {document.scan_status}</p>
                      </div>
                      {['uploaded','approved'].includes(document.status) && <button type="button" onClick={() => downloadDocument(document.id)} className="text-xs font-bold text-primary-800 underline">Download</button>}
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-xs leading-5 text-slate-500">Your documents are stored privately. The Career Hub team will review them before your organization can be verified.</p>
              </div>
            )}
          </section>
        ))}
      </div>
      <section className="mt-10 border-t border-slate-200 pt-7">
        <h2 className="text-xl font-extrabold text-primary-950">Your opportunities</h2>
        <div className="mt-4 divide-y divide-slate-200">
          {workspace.opportunities.map(opportunity => (
            <div key={opportunity.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div>
                <p className="text-sm font-bold text-slate-800">{opportunity.title}</p>
                <p className="mt-1 text-xs text-slate-500">{opportunity.country_code} · {opportunity.status.replaceAll('_', ' ')}</p>
              </div>
              <div className="flex gap-3">{['draft','rejected'].includes(opportunity.status) && <Link to={`/career-hub/employer/opportunities/${opportunity.id}`} className="text-xs font-bold text-primary-800 underline">Edit draft</Link>}<Link to={`/career-hub/employer/matches/${opportunity.id}`} className="text-xs font-bold text-primary-800 underline">Review compatibility</Link></div>
            </div>
          ))}
          {workspace.opportunities.length === 0 && <p className="py-4 text-sm text-slate-500">No opportunities have been created.</p>}
        </div>
      </section>
    </CareerHubFrame>
  );
}

function DocumentUpload({ employerId, working, onUpload }) {
  const [type, setType] = useState('registration_certificate');
  const [file, setFile] = useState(null);
  return (
    <form className="career-hub-form" onSubmit={event => { event.preventDefault(); onUpload(employerId, file, type); }} className="flex w-full flex-wrap items-center gap-3">
      <select aria-label="Verification document type" value={type} onChange={event => setType(event.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs text-slate-800">
        <option value="registration_certificate">Registration certificate</option>
        <option value="operating_license">Operating licence</option>
        <option value="tax_registration">Tax registration</option>
        <option value="authorization_letter">Authorization letter</option>
        <option value="other">Other supporting document</option>
      </select>
      <input aria-label="Verification file" type="file" accept=".pdf,.docx,.jpg,.jpeg,.png" onChange={event => setFile(event.target.files?.[0] || null)} className="min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700" />
      <button type="submit" disabled={!file || working} className="career-hub-action-primary rounded-xl border border-primary-700 px-4 py-2.5 text-xs font-bold text-primary-900 disabled:opacity-40">{working ? 'Uploading…' : 'Upload document'}</button>
    </form>
  );
}
