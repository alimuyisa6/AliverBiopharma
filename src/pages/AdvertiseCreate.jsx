import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon/Icon';
import AdStepIcon from '../components/Advertising/AdStepIcon';
import AdCampaignSuccess from '../components/Advertising/AdCampaignSuccess';
import PageHeader from '../components/PageHeader/PageHeader';
import { UI } from '../design-system';
import {
  getAdConfig,
  getAdPriceQuote,
  validateAdCampaignStep,
  createAdAdvertiser,
  createAdCampaign,
  createAdCreative,
  submitAdPlacement,
} from '../api/client';

function formatMoney(amount, currency = '') {
  const value = Number(amount);
  if (!Number.isFinite(value)) return '';
  return `${currency || ''} ${new Intl.NumberFormat().format(value)}`.trim();
}

export default function AdvertiseCreate() {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({});
  const [config, setConfig] = useState({
    levels: [],
    categories: [],
    placements: [],
    scopes: [],
    duration_tiers: [],
    workflow_steps: [],
    fields: [],
    defaults: {},
    workflow_copy: {},
  });
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [validating, setValidating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [estimatedPrice, setEstimatedPrice] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(null);

  useEffect(() => {
    let active = true;
    getAdConfig()
      .then((result) => {
        if (!active) return;
        setConfig({
          levels: result?.levels || [],
          categories: result?.categories || [],
          placements: result?.placements || [],
          scopes: result?.scopes || [],
          duration_tiers: result?.duration_tiers || [],
          workflow_steps: result?.workflow_steps || [],
          fields: result?.fields || [],
          defaults: result?.defaults || {},
          workflow_copy: result?.workflow_copy || {},
        });
        setForm(result?.defaults || {});
      })
      .catch((requestError) => {
        if (active) setError(requestError?.message || 'Unable to load advertising options.');
      })
      .finally(() => {
        if (active) setLoadingConfig(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedScope = useMemo(
    () => config.scopes.find((item) => item.id === form.scopeId) || null,
    [config.scopes, form.scopeId]
  );
  const selectedPlacement = useMemo(
    () => config.placements.find((item) => item.id === form.placementId) || null,
    [config.placements, form.placementId]
  );
  const selectedDuration = useMemo(
    () => config.duration_tiers.find((item) => item.id === form.durationTierId) || null,
    [config.duration_tiers, form.durationTierId]
  );
  const selectedCategory = useMemo(
    () => config.categories.find((item) => item.id === form.categoryId) || null,
    [config.categories, form.categoryId]
  );
  const selectedLevel = useMemo(
    () => config.levels.find((item) => item.id === form.levelId) || null,
    [config.levels, form.levelId]
  );
  const currentStep = config.workflow_steps[step] || null;
  const workflowCopy = config.workflow_copy || {};

  useEffect(() => {
    let active = true;
    if (!form.placementId || !form.scopeId || !form.durationTierId) {
      setEstimatedPrice(null);
      return () => {
        active = false;
      };
    }
    getAdPriceQuote(form.placementId, form.scopeId, form.durationTierId)
      .then((quote) => {
        if (active) setEstimatedPrice(quote || null);
      })
      .catch(() => {
        if (active) setEstimatedPrice(null);
      });
    return () => {
      active = false;
    };
  }, [form.placementId, form.scopeId, form.durationTierId]);

  function isFieldVisible(field, values = form) {
    const scope = config.scopes.find((item) => item.id === values.scopeId);
    if (field.visibility_rule === 'scope_not_all_levels') {
      return Boolean(scope && scope.scope_type !== 'all_levels');
    }
    if (field.visibility_rule === 'scope_specific_class') {
      return Boolean(scope?.scope_type === 'specific_class' && values.levelId);
    }
    return true;
  }

  function getFieldOptions(field, values = form) {
    if (field.option_source === 'categories') return config.categories;
    if (field.option_source === 'scopes') return config.scopes;
    if (field.option_source === 'levels') return config.levels;
    if (field.option_source === 'groups') {
      return config.levels.find((item) => item.id === values.levelId)?.groups || [];
    }
    if (field.option_source === 'placements') return config.placements;
    if (field.option_source === 'duration_tiers') return config.duration_tiers;
    return [];
  }

  function getOptionValue(field, option) {
    return field.option_source === 'groups' ? option.name : option.id;
  }

  function getOptionTitle(field, option) {
    if (field.option_source === 'categories') return option.label;
    if (field.option_source === 'scopes') return option.description;
    if (field.option_source === 'levels') return option.display_name;
    if (field.option_source === 'groups') return option.name;
    if (field.option_source === 'placements') return option.display_name;
    if (field.option_source === 'duration_tiers') return option.label;
    return '';
  }

  function getOptionDescription(field, option) {
    if (field.option_source === 'placements') return option.description;
    if (field.option_source === 'duration_tiers') return `${option.duration_days} days`;
    if (field.option_source === 'groups') return option.description || '';
    return '';
  }

  function updateField(fieldKey, value) {
    setForm((current) => {
      const next = { ...current, [fieldKey]: value };
      config.fields.forEach((field) => {
        if (field.field_key !== fieldKey && !isFieldVisible(field, next)) {
          next[field.field_key] = '';
        }
      });
      return next;
    });
    setError('');
  }

  function renderField(field) {
    const options = getFieldOptions(field);
    const value = form[field.field_key] || '';
    const controlClass = field.input_type === 'select' ? UI.selectBase : UI.inputBase;

    if (field.input_type === 'radio_cards') {
      return (
        <fieldset className="grid gap-3" key={field.field_key}>
          <legend className="mb-2 text-sm font-semibold text-slate-700">{field.label}</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {options.map((option) => {
              const optionValue = getOptionValue(field, option);
              const selected = value === optionValue;
              return (
                <label
                  key={optionValue}
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition ${selected ? 'border-primary-500 bg-primary-50 ring-2 ring-primary-100' : 'border-border bg-white hover:border-primary-200 hover:bg-primary-50/40'}`}
                >
                  <input
                    type="radio"
                    name={field.field_key}
                    value={optionValue}
                    checked={selected}
                    onChange={(event) => updateField(field.field_key, event.target.value)}
                    required={field.is_required}
                    className="mt-1 h-4 w-4 shrink-0 accent-primary-700"
                  />
                  <span className="min-w-0 flex-1">
                    <strong className="block text-sm">{getOptionTitle(field, option)}</strong>
                    {getOptionDescription(field, option) && (
                      <small className="mt-1 block text-xs leading-5 text-muted">{getOptionDescription(field, option)}</small>
                    )}
                  </span>
                  {field.option_source === 'placements' && (
                    <em className="shrink-0 text-xs font-semibold not-italic">{formatMoney(option.base_price_amount, option.currency)}</em>
                  )}
                </label>
              );
            })}
          </div>
        </fieldset>
      );
    }

    if (field.input_type === 'select') {
      return (
        <label key={field.field_key} className="grid min-w-0 gap-2 text-sm font-semibold text-slate-700">
          {field.label}
          <select
            value={value}
            onChange={(event) => updateField(field.field_key, event.target.value)}
            required={field.is_required}
            className={`${controlClass} border-border`}
          >
            <option value="">{field.placeholder}</option>
            {options.map((option) => {
              const optionValue = getOptionValue(field, option);
              return <option value={optionValue} key={optionValue}>{getOptionTitle(field, option)}</option>;
            })}
          </select>
        </label>
      );
    }

    const commonProps = {
      value,
      onChange: (event) => updateField(field.field_key, event.target.value),
      placeholder: field.placeholder || undefined,
      maxLength: field.max_length || undefined,
      required: field.is_required,
      className: `${UI.inputBase} border-border`,
    };

    return (
      <label key={field.field_key} className="grid min-w-0 gap-2 text-sm font-semibold text-slate-700">
        {field.label}
        {field.input_type === 'textarea'
          ? <textarea {...commonProps} rows={5} className={`${UI.inputBase} min-h-32 resize-y border-border`} />
          : <input {...commonProps} type={field.input_type} />}
      </label>
    );
  }

  function getSummaryValue(field) {
    const value = form[field.field_key];
    if (!value) return '';
    if (field.option_source) {
      const option = getFieldOptions(field).find((item) => String(getOptionValue(field, item)) === String(value));
      return option ? getOptionTitle(field, option) : value;
    }
    return value;
  }

  async function validateStep(stepKey) {
    const result = await validateAdCampaignStep(stepKey, form);
    return result?.errors?.[0]?.message || '';
  }

  async function nextStep() {
    if (!currentStep) return;
    setValidating(true);
    setError('');
    try {
      const validationError = await validateStep(currentStep.step_key);
      if (validationError) {
        setError(validationError);
        return;
      }
      setStep((current) => Math.min(current + 1, config.workflow_steps.length - 1));
    } catch (requestError) {
      setError(requestError?.message || 'Unable to validate this step. Please try again.');
    } finally {
      setValidating(false);
    }
  }

  function previousStep() {
    setError('');
    setStep((current) => Math.max(current - 1, 0));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const validationError = await validateStep('all');
      if (validationError) {
        setError(validationError);
        return;
      }

      const advertiser = await createAdAdvertiser({
        name: String(form.advertiserName || '').trim(),
        contact_email: String(form.contactEmail || '').trim(),
        contact_phone: String(form.contactPhone || '').trim() || undefined,
        website: String(form.website || '').trim() || undefined,
      });
      const campaign = await createAdCampaign({
        advertiser_id: advertiser.id,
        title: String(form.campaignTitle || '').trim(),
        content_category: form.categoryId,
        landing_url: String(form.landingUrl || '').trim(),
      });
      const creative = await createAdCreative({
        campaign_id: campaign.id,
        headline: String(form.headline || '').trim(),
        body_text: String(form.bodyText || '').trim() || undefined,
        cta_text: String(form.ctaText || '').trim() || undefined,
      });
      const placement = await submitAdPlacement({
        campaign_id: campaign.id,
        placement_id: form.placementId,
        scope_id: form.scopeId,
        duration_tier_id: form.durationTierId,
        creative_id: creative.id,
        start_date: form.startDate,
        level_id: form.levelId || undefined,
        class_name: form.className || undefined,
      });

      setSuccess({
        campaign,
        campaignPlacementId: placement.campaign_placement_id,
        placement: placement.placement || placement,
      });
    } catch (requestError) {
      setError(requestError?.message || 'We could not submit your campaign. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  if (success) {
    return (
      <AdCampaignSuccess
        campaign={success.campaign}
        placement={{
          ...(success.placement || {}),
          campaign_placement_id: success.campaignPlacementId,
          placement_name: success.placement?.placement_name || selectedPlacement?.display_name,
          scope_name: success.placement?.scope_name || selectedScope?.description || selectedScope?.scope_type,
          duration_label: success.placement?.duration_label || selectedDuration?.label,
          start_date: success.placement?.start_date || form.startDate,
          final_price: success.placement?.final_price || estimatedPrice?.final_price,
          currency: success.placement?.currency || estimatedPrice?.currency || selectedPlacement?.currency,
        }}
      />
    );
  }

  const visibleFields = currentStep
    ? config.fields.filter((field) => field.step_key === currentStep.step_key && isFieldVisible(field))
    : [];
  const summaryFields = config.fields.filter((field) => Boolean(form[field.field_key]));
  const wizardTitle = workflowCopy.wizard_title || {};

  return (
    <main className="min-h-screen bg-background px-5 py-10 text-foreground sm:px-8 sm:py-14">
      <section className="mx-auto mb-10 max-w-7xl">
        <Link to="/advertise" className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-primary-700 no-underline hover:text-primary-900">
          <Icon name="arrow-left" />
          Advertising
        </Link>
        <PageHeader
          label={workflowCopy.wizard_label?.title || ''}
          title={wizardTitle.title || ''}
          subtitle={wizardTitle.description || ''}
        />
        <div className="mx-auto mt-8 flex max-w-7xl flex-wrap gap-2">
          {config.workflow_steps.map((item, index) => (
            <div
              className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold transition ${index === step ? 'border-primary-700 bg-primary-700 text-white' : index < step ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-border bg-white text-slate-500'}`}
              key={item.step_key}
            >
              <span>{String(index + 1).padStart(2, '0')}</span>
              <strong>{item.title}</strong>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl items-start gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(280px,0.7fr)]">
        <form className="min-w-0 rounded-3xl border border-border bg-white p-5 shadow-sm sm:p-8" onSubmit={handleSubmit}>
          {loadingConfig && (
            <div className="flex min-h-48 items-center justify-center rounded-2xl bg-primary-50 text-sm font-semibold text-primary-800">
              Loading advertising options…
            </div>
          )}

          {!loadingConfig && currentStep && (
            <div className="space-y-7">
              <div className="mb-2 max-w-2xl space-y-3">
                <h2>{currentStep.heading}</h2>
                <p>{currentStep.description}</p>
              </div>

              {currentStep.step_key === 'review' ? (
                <div className="grid gap-3">
                  {summaryFields.map((field) => (
                    <div key={field.field_key} className="flex flex-col gap-1 rounded-xl border border-border bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
                      <span>{field.label}</span>
                      <strong className="break-words sm:text-right">{getSummaryValue(field)}</strong>
                    </div>
                  ))}
                  {estimatedPrice && (
                    <div className="mt-5 rounded-2xl border border-primary-200 bg-primary-50 p-5 text-primary-800">
                      <span>Estimated campaign cost</span>
                      <strong className="mt-2 block text-xl">{formatMoney(estimatedPrice.final_price, estimatedPrice.currency)}</strong>
                      <small className="mt-2 block">Your final price will be confirmed when you submit the campaign.</small>
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid gap-5">
                  {visibleFields.map(renderField)}
                </div>
              )}
            </div>
          )}

          {error && <div className={UI.status.error} role="alert">{error}</div>}

          {!loadingConfig && currentStep && (
            <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6">
              {step > 0 ? (
                <button type="button" className={UI.secondaryButton} onClick={previousStep} disabled={submitting || validating}>Back</button>
              ) : (
                <Link to="/advertise" className="text-sm font-semibold text-primary-700 underline underline-offset-4 hover:text-primary-900">Cancel</Link>
              )}
              {step < config.workflow_steps.length - 1 ? (
                <button type="button" className={UI.primaryButton} onClick={nextStep} disabled={submitting || validating}>
                  {validating ? 'Checking…' : 'Continue'}
                </button>
              ) : (
                <button type="submit" className={UI.primaryButton} disabled={submitting || validating}>
                  {submitting ? 'Submitting…' : 'Submit campaign'}
                </button>
              )}
            </div>
          )}
        </form>

        <aside className="sticky top-24 rounded-3xl border border-primary-800 bg-primary-900 p-6 text-white shadow-xl [&_h2]:text-white [&_p]:text-blue-100 [&_a]:text-secondary-100">
          <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-white/10 text-secondary-200">
            <AdStepIcon name={currentStep?.icon_key || 'campaign'} size={38} />
          </div>
          <span className="text-xs font-bold uppercase tracking-[0.15em] text-secondary-100">{workflowCopy.sidebar_label?.title}</span>
          <h2>{workflowCopy.sidebar_heading?.title}</h2>
          <p>{workflowCopy.sidebar_description?.title}</p>
          <Link to="/advertise" className="text-sm font-semibold text-secondary-100 underline underline-offset-4 hover:text-white">
            {workflowCopy.sidebar_link?.title}
          </Link>
        </aside>
      </section>
    </main>
  );
}
