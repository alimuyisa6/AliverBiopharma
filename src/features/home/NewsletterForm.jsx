import Button from '../../components/Button/Button';
import Input from '../../components/Input/Input';

export function NewsletterForm({ email, status, loading = false, onChange, onSubmit }) {
  return (
    <section className="w-full overflow-hidden bg-white px-5 pb-14 pt-0 sm:px-8 sm:pb-20" aria-labelledby="lernwick-newsletter-title">
      <div className="mx-auto w-full max-w-5xl">
        <div className="relative mx-auto -mt-1 w-full overflow-hidden sm:rounded-b-[2rem]">
          <img
            src="/images/newsletter-envelope.svg"
            alt="An open envelope with a newsletter and a paper plane"
            className="block h-auto w-full object-cover"
            loading="lazy"
            decoding="async"
          />
        </div>
        <div className="mx-auto -mt-1 max-w-4xl text-center sm:-mt-3">
          <h2 id="lernwick-newsletter-title" className="text-4xl font-extrabold uppercase leading-none tracking-tight text-primary-800 sm:text-5xl lg:text-6xl">Subscribe</h2>
          <p className="mt-3 text-base font-medium leading-7 text-primary-800 sm:text-xl lg:text-2xl">Subscribe to our newsletter &amp; stay updated!</p>
        </div>
        <form onSubmit={onSubmit} className="mx-auto mt-9 flex w-full max-w-4xl flex-col gap-4 px-1 sm:mt-14 sm:gap-5 sm:px-3" aria-label="Subscribe to Aliver Biopharm updates">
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
          <Button className="w-full min-h-[4.25rem] rounded-xl text-base sm:min-h-[5rem] sm:text-lg" type="submit" loading={loading} loadingContext="brand" loadingLabel="Subscribing…">Subscribe now!</Button>
          {status && <p className={`rounded-xl px-4 py-3 text-center text-sm font-semibold ${status.success ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`} role="status" aria-live="polite">{status.message}</p>}
        </form>
      </div>
    </section>
  );
}
