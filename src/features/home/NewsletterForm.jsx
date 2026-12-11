import Button from '../../components/Button/Button';
import Input from '../../components/Input/Input';
import StorysetIllustration from '../../components/StorysetIllustration';

export function NewsletterForm({ email, status, loading = false, onChange, onSubmit, activeLevelName = "", activeGroupName = "" }) {
  return (
    <section className="w-full bg-primary-900 px-5 py-10 text-white sm:px-8 sm:py-12 lg:px-12" aria-labelledby="lernwick-newsletter-title">
      <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-5 rounded-lg border border-white/15 bg-white/10 p-4 sm:p-5 lg:grid-cols-[1fr_0.9fr] lg:gap-7">
        <div className="max-w-2xl">
          <h2 id="lernwick-newsletter-title" className="text-2xl font-bold leading-tight text-white sm:text-3xl">Keep growing your knowledge.</h2>
          <StorysetIllustration name="emailCampaign" alt="Email updates and newsletter" className="mx-auto mt-3 block w-48 bg-white object-contain sm:w-56 lg:w-60" />
          <p className="mt-3 text-sm leading-6 text-blue-100">Receive updates for {activeGroupName || activeLevelName || 'your learning interests'}, including relevant study tools and platform opportunities.</p>
        </div>
        <form onSubmit={onSubmit} className="min-w-0 rounded-lg border border-white/15 bg-white p-4 text-slate-800" aria-label="Subscribe to Aliver Biopharma updates">
          <label htmlFor="lernwick-newsletter-email" className="mb-3 block text-sm font-bold text-primary-900">Get learning updates in your inbox</label>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Input id="lernwick-newsletter-email" className="min-w-0 flex-1" type="email" placeholder="Enter your email address" value={email} onChange={onChange} required aria-label="Email address" />
            <Button className="shrink-0" type="submit" loading={loading} loadingContext="brand" loadingLabel="Subscribing…">Subscribe</Button>
          </div>
          {status && <p className={`mt-4 rounded-xl px-3 py-2 text-sm font-medium ${status.success ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`} role="status" aria-live="polite">{status.message}</p>}
        </form>
      </div>
    </section>
  );
}
