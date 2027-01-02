import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getCareerHubPublicInformation } from '../../api/client';
import CareerHubFrame from './CareerHubFrame';
import { CloudHighlight, Ribbon } from '../../components/ShapeLibrary';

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
      description="Find science jobs and connect with employers."
    >
      <section className="career-hub-hero">
        <div className="career-hub-hero-copy">
          <Ribbon variant="horizontal" tone="cyan">SCIENCE CAREERS</Ribbon>
          <h2>Find work that fits your skills.</h2>
          <p>
            Add your experience, then find jobs that suit you. Employers can post vacancies, but your details stay private until you agree to an introduction.
          </p>
          <div className="career-hub-hero-actions">
            <Link to="/career-hub/candidate/profile" className="career-hub-action-primary inline-flex min-h-12 items-center justify-center rounded-xl bg-primary-800 px-5 py-3 text-sm font-bold text-white no-underline">Build my profile</Link>
            <Link to="/career-hub/candidate/opportunities" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-primary-700 px-5 py-3 text-sm font-bold text-primary-900 no-underline">Find jobs</Link>
            <Link to="/career-hub/employer" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-slate-300 px-5 py-3 text-sm font-bold text-foreground no-underline">I'm an employer</Link>
          </div>
          {!loading && !information.terms && (
            <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950" role="status">
              Our terms are being finalised. Some actions may be unavailable for now.
            </p>
          )}
          {error && <p className="text-sm font-medium text-red-700" role="alert">{error}</p>}
        </div>
        <aside className="career-hub-hero-aside">
          <h3>How it works</h3>
          <ol>
            <li><strong>01</strong><span>Add your qualifications and experience.</span></li>
            <li><strong>02</strong><span>Employers post jobs and find suitable candidates.</span></li>
            <li><strong>03</strong><span>We share your details only when you agree.</span></li>
          </ol>
        </aside>
      </section>

      <section className="career-hub-section-heading">
        <CloudHighlight as="div" tone="cyan" className="inline-block max-w-full"><h2>Good matches start with clear information.</h2></CloudHighlight>
        <p>We look beyond job titles. Your skills, experience, work preferences and salary expectations all matter.</p>
      </section>
      <section className="career-hub-principles" aria-label="How Career Hub works">
        <article className="career-hub-principle rounded-xl border border-violet-200 bg-violet-50">
          <h3 className="text-violet-800">Find work in your field</h3>
          <p>See jobs related to your training and experience.</p>
        </article>
        <article className="career-hub-principle">
          <h3 className="text-violet-800">Know the details</h3>
          <p>Check the duties, qualifications, work setup and pay before you apply.</p>
        </article>
        <article className="career-hub-principle">
          <h3 className="text-violet-800">You're in control</h3>
          <p>Employers don't see your identity or private documents until you agree to an introduction.</p>
        </article>
      </section>

      <section className="career-hub-faq" aria-labelledby="career-hub-faq-heading">
        <h2 id="career-hub-faq-heading">Questions?</h2>
        {loading ? (
          <p className="mt-4 text-sm text-muted" role="status">Loading answers…</p>
        ) : (
          <div className="mt-4">
            {(information.faqs?.items || []).map(item => (
              <details key={item.id}>
                <summary>{item.question}</summary>
                <p className="mt-3">{item.answer}</p>
              </details>
            ))}
            {!information.faqs?.items?.length && <p className="mt-3 text-sm text-muted">No questions have been added yet.</p>}
          </div>
        )}
      </section>

      {information.terms && (
        <section className="mt-8 border-t border-border pt-7">
          <h2 className="text-xl font-extrabold text-primary-950">{information.terms.title}</h2>
          <p className="mt-2 text-xs text-muted">Version {information.terms.version}</p>
          <details className="mt-4">
            <summary>Read the terms and conditions</summary>
            <pre className="mt-4 whitespace-pre-wrap font-sans text-sm leading-7 text-foreground">{information.terms.policy_text}</pre>
          </details>
        </section>
      )}
    </CareerHubFrame>
  );
}
