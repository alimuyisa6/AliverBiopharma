import { Icon } from '../../design-system';

export default function PlatformOptionGrid({ options, onSelect, className = '', optionClassName = '', ariaLabel, disabled = false }) {
  return (
    <section className={('platform-onboarding__grid ' + className).trim()} aria-label={ariaLabel}>
      {options.map((option) => (
        <article className={('platform-onboarding__option ' + optionClassName).trim()} key={option.option_key}>
          <img
            className="platform-onboarding__art"
            src={option.illustration_path}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
          />
          <div className="platform-onboarding__copy">
            <h2 className="platform-onboarding__option-title">{option.title}</h2>
            <p className="platform-onboarding__option-description">{option.description}</p>
            <button className="platform-onboarding__action" type="button" onClick={() => onSelect(option)} disabled={disabled}>
              {option.action_label}
              <Icon name="arrow-right" size="sm" />
            </button>
          </div>
        </article>
      ))}
    </section>
  );
}