import Button from '../../components/Button/Button';
import StorysetIllustration from '../../components/StorysetIllustration';

const teaserIllustrations = { 'live-room': 'chat', tutor: 'teaching', collaboration: 'connectingTeams' };

export function SectionTeaser({
  title, intro, imageUrl, imageAlt, illustrationType, ctaLabel, onCtaClick, imageSide = 'right', backgroundTone = 'primary'
}) {
  const image = imageUrl || null;
  const storysetName = teaserIllustrations[illustrationType];
  const reverse = imageSide === 'left';
  const backgroundClass = backgroundTone === 'secondary' ? 'ab-section-surface-accent' : 'ab-section-surface-primary';

  return (
    <section className={`w-full px-5 py-8 sm:px-8 sm:py-10 lg:px-12 ${backgroundClass}`} aria-label={title}>
      <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-5 overflow-hidden rounded-lg border border-slate-200 bg-white p-4 sm:p-5 lg:grid-cols-2 lg:gap-7">
        <div className={`min-w-0 ${reverse ? 'lg:order-2' : ''}`}>
          <h2 className="max-w-xl text-2xl font-bold leading-tight text-primary-900 sm:text-3xl">{title}</h2>
          {intro && <p className="mt-2 max-w-xl text-sm leading-6 text-muted">{intro}</p>}
          <div className="mt-7">
            <Button variant="primary" className="ab-home-action" onClick={onCtaClick}>{ctaLabel}</Button>
          </div>
        </div>
        {(image || storysetName) && (
          <div className={`flex min-w-0 items-center justify-center ${reverse ? 'lg:order-1' : ''}`}>
            {image ? (
              <div className="overflow-hidden rounded-lg bg-slate-50">
                <img src={image} alt={imageAlt || ''} className="aspect-[5/4] h-full w-full object-cover" loading="lazy" />
              </div>
            ) : (
              <StorysetIllustration name={storysetName} alt={imageAlt || title} className="w-full max-w-[300px] bg-white object-contain" />
            )}
          </div>
        )}
      </div>
    </section>
  );
}
