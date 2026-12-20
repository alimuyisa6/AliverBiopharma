import Button from '../../components/Button/Button';
import Input from '../../components/Input/Input';

export function NewsletterForm({ email, status, loading = false, onChange, onSubmit }) {
  return (
    <section className="w-full overflow-hidden ab-section-surface-primary py-10 sm:py-14 lg:py-16" aria-labelledby="lernwick-newsletter-title">
      <div className="ab-section-inner">
        <div className="mx-auto w-full max-w-3xl">
          <div className="mx-auto w-full max-w-[14rem] sm:max-w-[17rem]">
            <img
              src="https://stories.freepiklabs.com/storage/15956/Email-campaign_Artboard-1.svg"
              alt="Illustration of an email campaign with a person and newsletter envelopes"
              className="block h-auto w-full object-contain"
              loading="lazy"
              decoding="async"
            />
            <a href="https://storyset.com/illustration/email-campaign/rafiki" target="_blank" rel="noopener noreferrer" className="mt-1 block text-center text-xs font-medium text-muted underline-offset-2 hover:underline">Illustration by Storyset</a>
          </div>
          <div className="mx-auto mt-2 max-w-2xl text-center">
            <h2 id="lernwick-newsletter-title" className="ab-section-title">Subscribe</h2>
            <p className="mt-2 text-sm font-medium leading-6 text-muted sm:text-base">Get news and updates from Aliver.</p>
          </div>
          <form onSubmit={onSubmit} className="mx-auto mt-6 flex w-full max-w-xl flex-col gap-3" aria-label="Subscribe to Aliver Biopharm updates">
            <Input
              id="lernwick-newsletter-email"
              className="w-full"
              type="email"
              placeholder="Enter your email address"
              value={email}
              onChange={onChange}
              required
              aria-label="Email address"
            />
            <div className="flex justify-center">
              <Button className="ab-home-action" type="submit" loading={loading} loadingContext="brand" loadingLabel="Subscribing…">Subscribe now!</Button>
            </div>
            {status && <p className={`rounded-control px-4 py-3 text-center text-sm font-semibold ${status.success ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`} role="status" aria-live="polite">{status.message}</p>}
          </form>
        </div>
      </div>
    </section>
  );
}
