import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getAdConfig } from '../api/client';
import Icon from '../components/Icon/Icon';
import AdStepIcon from '../components/Advertising/AdStepIcon';
import { useLayout } from '../contexts/LayoutContext';


export default function Advertise() {
  const { bootstrap } = useLayout();
  const [content, setContent] = useState({ benefits: [], audiences: [], landing_copy: {} });

  useEffect(() => {
    let active = true;
    getAdConfig().then((result) => {
      if (active) setContent({ benefits: result?.benefits || [], audiences: result?.audiences || [], landing_copy: result?.landing_copy || {} });
    }).catch(() => {
      if (active) setContent({ benefits: [], audiences: [], landing_copy: {} });
    });
    return () => { active = false; };
  }, []);
  const uiComponents = bootstrap?.ui_components || [];
  const component = uiComponents.find((item) => item.component_key === 'advertise_hero');
  const imageUrl = component?.properties?.image_url || '';
  const imageAlt = component?.properties?.image_alt || '';
  const copy = content.landing_copy || {};

  return (
    <main className="min-h-screen bg-background text-foreground">
      <section className="relative isolate overflow-hidden bg-primary-900 text-white">
        <div className="absolute inset-0 -z-0 bg-primary-800/30" aria-hidden="true" />
        <div className="relative mx-auto grid w-full max-w-7xl items-center gap-12 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-[1.05fr_0.95fr] lg:py-28">
          <div className="max-w-2xl">
                        <h1 className="mt-6 text-4xl font-extrabold leading-tight text-white sm:text-5xl lg:text-6xl">{copy.hero_title?.title}</h1>
            <p className="mt-6 max-w-xl text-lg leading-8 text-blue-100">{copy.hero_title?.description}</p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <a href="#start" className="inline-flex min-h-12 items-center justify-center rounded-xl bg-primary-700 px-6 py-3 font-bold text-white  transition hover:bg-primary-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">{copy.hero_primary_action?.title} <Icon name="arrow-right" /></a>
              <a href="#how-it-works" className="inline-flex min-h-11 items-center font-semibold text-white underline decoration-white/50 underline-offset-4 transition hover:text-secondary-100">{copy.hero_secondary_action?.title}</a>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-xl">
            <div className="absolute -inset-3 rounded-[2rem] bg-accent/20" aria-hidden="true" />
            {imageUrl && <img className="relative block aspect-[5/4] w-full rounded-[1.75rem] border border-white/20 object-cover " src={imageUrl} alt={imageAlt} width="1200" height="960" loading="eager" fetchPriority="high" decoding="async" />}
            <div className="absolute -bottom-5 left-4 right-4 rounded-2xl border border-white/20 bg-white/95 p-4 text-primary-900  sm:left-8 sm:right-8">
              <div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-100 text-primary-700"><AdStepIcon name={copy.audience_badge_heading?.icon_key || "audience"} size={24} /></span><div><strong className="block text-sm font-bold">{copy.audience_badge_heading?.title}</strong><span className="text-xs text-slate-600">{copy.audience_badge_heading?.description}</span></div></div>
            </div>
          </div>
        </div>
      </section>

      <section className="w-full border-y border-amber-200 bg-amber-50 px-5 py-16 sm:px-8 sm:py-20" aria-labelledby="advertise-programmes-title">
        <div className="mx-auto max-w-7xl">
          <div className="mx-auto max-w-2xl text-center">
            <h2 id="advertise-programmes-title" className="text-3xl font-extrabold text-primary-900 sm:text-4xl">{copy.audiences_heading?.title}</h2>
            <p className="mt-4 text-base text-slate-600">{copy.audiences_heading?.description}</p>
          </div>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {content.audiences.map((programme,index)=><article className="flex gap-4 rounded-2xl border border-border bg-white p-6 transition  hover:border-primary-300 hover:" key={programme.level_id}>
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-900 text-sm font-extrabold text-white">{String(index+1).padStart(2,'0')}</span>
              <div><h3 className="text-lg font-bold text-primary-900">{programme.title}</h3><p className="mt-2 text-sm leading-6 text-slate-600">{programme.description}</p></div>
            </article>)}
          </div>
        </div>
      </section>

      <section className="w-full border-y border-teal-200 bg-teal-50 px-5 py-16 sm:px-8 sm:py-20" id="how-it-works" aria-labelledby="advertise-benefits-title">
        <div className="mx-auto max-w-7xl">
          <div className="mx-auto max-w-2xl text-center">
            <h2 id="advertise-benefits-title" className="mt-3 text-3xl font-extrabold text-primary-900 sm:text-4xl">{copy.benefits_heading?.title}</h2>
            <p className="mt-4 text-base text-slate-600">{copy.benefits_heading?.description}</p>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {content.benefits.map(benefit=><article className="rounded-2xl border border-border bg-white p-7  transition  hover:" key={benefit.content_key}>
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-100 text-teal-800"><AdStepIcon name={benefit.icon_key} size={28} /></div>
              <h3 className="mt-5 text-xl font-bold text-primary-900">{benefit.title}</h3>
              <p className="mt-3 text-sm leading-7 text-slate-600">{benefit.description}</p>
            </article>)}
          </div>
        </div>
      </section>

      <section className="w-full border-y border-violet-200 bg-violet-50 px-5 py-16 sm:px-8 sm:py-20" id="start">
        <div className="mx-auto grid max-w-7xl items-center gap-10 lg:grid-cols-[1fr_0.8fr]">
          <div className="max-w-2xl">
                        <h2 className="mt-3 text-3xl font-extrabold text-primary-900 sm:text-4xl">{copy.cta_heading?.title}</h2>
            <p className="mt-4 text-base leading-7 text-slate-600">{copy.cta_heading?.description}</p>
            <Link to="/advertise/create" className="mt-7 inline-flex min-h-12 items-center justify-center gap-3 rounded-xl bg-violet-700 px-6 py-3 font-bold text-white transition hover:bg-violet-800">{copy.cta_action?.title} <Icon name="arrow-right" /></Link>
          </div>
          <div className="flex gap-4 rounded-2xl border border-border bg-white p-6 ">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white text-primary-700"><AdStepIcon name={copy.trust_heading?.icon_key || "review"} size={34} /></span>
            <div><h3 className="text-lg font-bold text-primary-900">{copy.trust_heading?.title}</h3><p className="mt-2 text-sm leading-7 text-slate-700">{copy.trust_heading?.description}</p></div>
          </div>
        </div>
      </section>
    </main>
  );
}
