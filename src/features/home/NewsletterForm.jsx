import Button from '../../components/Button/Button';
import Input from '../../components/Input/Input';
import NewsletterIllustration from './NewsletterIllustration';

export function NewsletterForm({ email, status, loading = false, onChange, onSubmit, activeLevelName = "", activeGroupName = "" }) {
  return (
    <section className="w-full overflow-hidden bg-white pb-14 text-[#222132] sm:pb-16" aria-labelledby="lernwick-newsletter-title">
      <div className="relative flex min-h-[15rem] items-center justify-center bg-[#00B2FF] px-5 pb-8 pt-7 sm:min-h-[18rem]">
        <NewsletterIllustration className="relative z-10 block w-full max-w-[25rem] sm:max-w-[31rem]" />
        <div className="pointer-events-none absolute -bottom-12 left-[-8%] h-24 w-[116%] rounded-[50%] bg-white" aria-hidden="true" />
      </div>
      <div className="relative z-10 mx-auto -mt-1 w-full max-w-3xl px-5 text-center sm:px-8">
        <h2 id="lernwick-newsletter-title" className="text-3xl font-extrabold uppercase tracking-tight text-[#003294] sm:text-4xl">Subscribe</h2>
        <p className="mx-auto mt-2 max-w-2xl text-base font-medium leading-7 text-[#003294] sm:text-lg">
          Subscribe to our newsletter and stay updated with {activeGroupName || activeLevelName || 'AliverBiopharm'}.
        </p>
        <form onSubmit={onSubmit} className="mx-auto mt-8 w-full max-w-3xl" aria-label="Subscribe to AliverBiopharm updates">
          <label htmlFor="lernwick-newsletter-email" className="sr-only">Email address</label>
          <Input
            id="lernwick-newsletter-email"
            className="min-h-[3.75rem] w-full rounded-2xl border-2 border-[#C5C5D2] bg-white px-5 text-center text-base text-[#222132] placeholder:text-[#5C5B6C] focus:border-[#00B2FF] sm:min-h-[4rem]"
            type="email"
            placeholder="Enter your email address"
            value={email}
            onChange={onChange}
            required
            aria-label="Email address"
          />
          <Button
            className="mt-4 min-h-[3.75rem] w-full rounded-2xl bg-[#F37F29] px-6 text-base font-bold text-white shadow-[0_4px_0_#D96518] hover:bg-[#E96F1B] sm:min-h-[4rem]"
            type="submit"
            loading={loading}
            loadingContext="brand"
            loadingLabel="Subscribing…"
          >
            Subscribe now!
          </Button>
          {status && <p className={`mt-4 rounded-xl px-4 py-3 text-sm font-semibold ${status.success ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`} role="status" aria-live="polite">{status.message}</p>}
        </form>
      </div>
    </section>
  );
}
