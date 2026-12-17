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
        if (active) setError('Career Hub information could not be loaded. Please try again shortly.');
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
      description="A professional space for scientific talent and organizations to connect around relevant work."
    >
      <section className="career-hub-hero">
        <div className="career-hub-hero-copy">
          <p>Scientific careers and opportunities</p>
          <h2>Find work that makes use of what you know.</h2>
          <p>
            Set out your training, experience and work preferences, then explore opportunities that fit your professional background. Organizations can share vacancies and review suitable matches. Your personal details remain private until you agree to an introduction.
          </p>
          <div className="career-hub-hero-actions">
            <Link to="/career-hub/candidate/profile" className="career-hub-action-primary inline-flex min-h-12 items-center justify-center rounded-xl bg-primary-800 px-5 py-3 text-sm font-bold text-white no-underline">Create my profile</Link>
            <Link to="/career-hub/candidate/opportunities" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-primary-700 px-5 py-3 text-sm font-bold text-primary-900 no-underline">View opportunities</Link>
            <Link to="/career-hub/employer" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-slate-300 px-5 py-3 text-sm font-bold text-slate-700 no-underline">I represent an organization</Link>
          </div>
          {!loading && !information.terms && (
            <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950" role="status">
              The public terms are awaiting administrative approval. Submissions remain subject to the active service rules.
            </p>
          )}
          {error && <p className="text-sm font-medium text-red-700" role="alert">{error}</p>}
        </div>
        <aside className="career-hub-hero-aside">
          <h3>From profile to introduction</h3>
          <ol>
            <li><strong>01</strong><span>Professionals add their qualifications, experience and work preferences.</span></li>
            <li><strong>02</strong><span>Organizations publish roles and review relevant, privacy-protected matches.</span></li>
            <li><strong>03</strong><span>An introduction moves forward only when the candidate agrees.</span></li>
          </ol>
        </aside>
      </section>

      <section className="career-hub-section-heading">
        <h2>Clear information. Considered connections.</h2>
        <p>Finding the right role takes more than matching job titles. Career Hub considers professional background, role requirements, working arrangements and compensation expectations.</p>
      </section>
      <section className="career-hub-principles" aria-label="How Career Hub works">
        <article className="career-hub-principle">
          <h3>Work within your field</h3>
          <p>Explore opportunities related to scientific disciplines, relevant training and practical experience.</p>
        </article>
        <article className="career-hub-principle">
          <h3>Know what is expected</h3>
          <p>Review the role, required qualifications, responsibilities, work arrangement and stated pay range.</p>
        </article>
        <article className="career-hub-principle">
          <h3>Stay in control</h3>
          <p>A match does not reveal your identity or private documents. You decide whether an introduction can take place.</p>
        </article>
      </section>

      <section className="career-hub-faq">
        <h2>Common questions</h2>
        {loading ? (
          <p className="mt-4 text-sm text-slate-500">Loading published answers…</p>
        ) : (
          <div className="mt-4">
            {(information.faqs?.items || []).map(item => (
              <details key={item.id}>
                <summary>{item.question}</summary>
                <p className="mt-3">{item.answer}</p>
              </details>
            ))}
            {!information.faqs?.items?.length && <p className="mt-3 text-sm text-slate-600">There are no published questions yet.</p>}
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
