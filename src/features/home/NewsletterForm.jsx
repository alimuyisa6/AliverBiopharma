import Button from '../../components/Button/Button';
import Input from '../../components/Input/Input';

export function NewsletterForm({ email, status, loading = false, onChange, onSubmit }) {
  return (
    <section className="w-full overflow-hidden bg-[#EAF7FC] py-10 sm:py-14 lg:py-16" aria-labelledby="lernwick-newsletter-title">
      <div className="ab-section-inner">
        <div className="mx-auto w-full max-w-3xl">
          <div className="mx-auto w-full max-w-[14rem] sm:max-w-[17rem]">
            <img
              src="/images/newsletter-envelope.svg"
              alt="An open envelope with a newsletter and a paper plane"
              className="block h-auto w-full object-contain"
              loading="lazy"
              decoding="async"
            />
          </div>
          <div className="mx-auto mt-2 max-w-2xl text-center">
            <h2 id="lernwick-newsletter-title" className="ab-section-title">Subscribe</h2>
            <p className="mt-2 text-sm font-medium leading-6 text-muted sm:text-base">Subscribe to our newsletter &amp; stay updated!</p>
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
              <Button className="ab-home-action w-full max-w-xs" type="submit" loading={loading} loadingContext="brand" loadingLabel="Subscribing…">Subscribe now!</Button>
            </div>
            {status && <p className={`rounded-control px-4 py-3 text-center text-sm font-semibold ${status.success ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`} role="status" aria-live="polite">{status.message}</p>}
          </form>
        </div>
      </div>
    </section>
  );
}
