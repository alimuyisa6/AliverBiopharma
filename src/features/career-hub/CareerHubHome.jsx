import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getCareerHubPublicInformation } from '../../api/client';
import CareerHubFrame from './CareerHubFrame';

export default function CareerHubHome() {
  const [information, setInformation] = useState({ terms: null, faqs: { items: [] } });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getCareerHubPublicInformation()
      .then(result => {
        if (active) setInformation(result || { terms: null, faqs: { items: [] } });
      })
      .catch(() => {
        if (active) setError('We could not load the Career Hub information just now. Please try again shortly.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  return (
    <CareerHubFrame
      audience="candidate"
      title="Career Hub"
      description="A place for scientific professionals and organizations to find the right professional connections."
    >
      <section className="career-hub-hero">
        <div className="career-hub-hero-copy">
          <p>Careers in science and health</p>
          <h2>Good work starts with the right connection.</h2>
          <p>
            Whether you are building your career or looking for someone with the right scientific experience, Career Hub helps bring people and suitable opportunities together. Create a profile, explore available roles or register your organization.
          </p>
          <div className="career-hub-hero-actions">
            <Link to="/career-hub/candidate/profile" className="inline-flex min-h-12 items-center justify-center rounded-xl bg-primary-800 px-5 py-3 text-sm font-bold text-white no-underline">
              Build my professional profile
            </Link>
            <Link to="/career-hub/candidate/opportunities" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-primary-700 px-5 py-3 text-sm font-bold text-primary-900 no-underline">
              Browse opportunities
            </Link>
            <Link to="/career-hub/employer" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-slate-300 px-5 py-3 text-sm font-bold text-slate-700 no-underline">
              I'm hiring
            </Link>
          </div>
        </div>
        <aside className="career-hub-hero-aside">
          <h3>How it works</h3>
          <ol>
            <li><strong>01</strong><span>Set out your experience, qualifications and the work you are looking for.</span></li>
            <li><strong>02</strong><span>Organizations publish roles and review relevant professional matches.</span></li>
            <li><strong>03</strong><span>Your details are shared for an introduction only when you agree.</span></li>
          </ol>
        </aside>
      </section>

      <section className="career-hub-section-heading">
        <h2>Built around professional trust</h2>
        <p>Career decisions involve more than a job title. The service is designed to keep the important details clear and give both sides control over the next step.</p>
      </section>
      <section className="career-hub-principles" aria-label="Career Hub principles">
        <article className="career-hub-principle">
          <h3>Relevant scientific work</h3>
          <p>Explore opportunities connected to scientific disciplines, professional training and practical experience.</p>
        </article>
        <article className="career-hub-principle">
          <h3>Clear expectations</h3>
          <p>Qualifications, responsibilities, work arrangements and compensation are considered when assessing suitability.</p>
        </article>
        <article className="career-hub-principle">
          <h3>Your details stay yours</h3>
          <p>An employer cannot receive your identity or private documents through a match alone. You decide whether to accept an introduction.</p>
        </article>
      </section>

      <section className="career-hub-faq">
        <h2>Questions about Career Hub</h2>
        {loading ? (
          <p className="mt-4 text-sm text-slate-500">Loading answers…</p>
        ) : (
          <div className="mt-4">
            {(information.faqs?.items || []).map(item => (
              <details key={item.id}>
                <summary>{item.question}</summary>
                <p>{item.answer}</p>
              </details>
            ))}
            {!information.faqs?.items?.length && <p className="mt-3 text-sm text-slate-600">There are no published questions yet. Please check back as the service information is updated.</p>}
          </div>
        )}
        {error && <p className="mt-4 text-sm font-medium text-red-700" role="alert">{error}</p>}
      </section>

      {information.terms && (
        <section className="mt-8 border-t border-slate-200 pt-7">
          <h2 className="text-xl font-extrabold text-primary-950">{information.terms.title}</h2>
          <p className="mt-2 text-xs text-slate-500">Version {information.terms.version}</p>
          <details className="mt-4">
            <summary>Read the current terms and conditions</summary>
            <pre className="mt-4 whitespace-pre-wrap font-sans text-sm leading-7 text-slate-700">{information.terms.policy_text}</pre>
          </details>
        </section>
      )}
    </CareerHubFrame>
  );
}
