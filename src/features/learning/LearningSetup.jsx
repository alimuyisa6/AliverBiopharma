import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { getRequest, apiCall } from '../../api/client';
import { useAuth } from '../../contexts/AuthContext';
import { Icon } from '../../design-system';

export default function LearningSetup() {
  const navigate = useNavigate();
  const location = useLocation();
  const requestedLevelId = new URLSearchParams(location.search).get('level_id') || '';
  const { user, loading: authLoading, refresh } = useAuth();
  const [catalogue, setCatalogue] = useState({ levels: [], groups: [], studies: [] });
  const [countries, setCountries] = useState([]);
  const [countryCode, setCountryCode] = useState(user?.profile?.learning_country_code || '');
  const [countryLoading, setCountryLoading] = useState(true);
  const [countrySaving, setCountrySaving] = useState(false);
  const [levelId, setLevelId] = useState(requestedLevelId || user?.profile?.active_level_id || '');
  const [groupId, setGroupId] = useState(user?.profile?.active_group_id || '');
  const [studyId, setStudyId] = useState(user?.profile?.active_study_unit_id || '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      getRequest('onboarding', 'learning_countries'),
      getRequest('onboarding', 'learning_options')
    ])
      .then(([countryResult, options]) => {
        if (!active) return;
        setCountries(countryResult?.countries || options?.countries || []);
        const savedCountry = options?.country?.code || user?.profile?.learning_country_code || '';
        setCountryCode(savedCountry);
        setCatalogue(options || { levels: [], groups: [], studies: [] });
        const availableLevels = options?.levels || [];
        setLevelId((current) => availableLevels.some((level) => level.id === current)
          ? current
          : availableLevels.some((level) => level.id === user?.profile?.active_level_id)
            ? user.profile.active_level_id
            : '');
      })
      .catch(() => {
        if (active) setError('We could not load learning countries. Please try again.');
      })
      .finally(() => {
        if (active) {
          setCountryLoading(false);
          setLoading(false);
        }
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!levelId) {
      setCatalogue((current) => ({ ...current, groups: [], studies: [], study_label: undefined, selected_level: undefined, selected_group: undefined }));
      return undefined;
    }

    let active = true;
    setCatalogue((current) => ({ ...current, groups: [], studies: [], study_label: undefined, selected_level: undefined, selected_group: undefined }));
    setLoading(true);
    setError('');

    getRequest('onboarding', 'learning_options', { level_id: levelId, country_code: countryCode })
      .then((result) => {
        if (active) {
          setCatalogue((current) => ({ ...current, ...result }));
          setGroupId((current) => result.groups?.some((group) => group.id === current && group.level_id === levelId)
            ? current
            : result.auto_selected_group_id || '');
          setStudyId((current) => result.studies?.some((study) => study.id === current)
            ? current
            : result.auto_selected_study_id || '');
        }
      })
      .catch((loadError) => {
        if (active) setError(loadError?.message || 'This learning area is not available for the selected country yet. Choose another country or learning area.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [levelId, countryCode]);

  useEffect(() => {
    const selectedGroupIsValid = catalogue.groups.some((group) => group.id === groupId && group.level_id === levelId);
    if (!levelId || !groupId || !selectedGroupIsValid) {
      setCatalogue((current) => ({ ...current, studies: [] }));
      return undefined;
    }

    let active = true;
    setCatalogue((current) => ({ ...current, studies: [] }));
    setLoading(true);
    setError('');

    getRequest('onboarding', 'learning_options', { level_id: levelId, group_id: groupId, country_code: countryCode })
      .then((result) => {
        if (active) {
          setCatalogue((current) => ({
            ...current,
            studies: result.studies || [],
            selected_group: result.selected_group || current.selected_group,
            study_label: result.study_label || current.study_label
          }));
          setStudyId((current) => result.studies?.some((study) => study.id === current) ? current : '');
        }
      })
      .catch((loadError) => {
        if (active) setError(loadError?.message || 'We could not load the available subjects or course units.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [levelId, groupId, countryCode, catalogue.groups]);

  async function saveLearningSetup() {
    const selectedStudy = catalogue.studies.find((study) => study.id === studyId);
    const selection = {
      country_code: countryCode,
      level_id: levelId,
      group_id: groupId,
      catalog_id: selectedGroup?.catalog_id || '',
      unit_id: studyId,
      study_slug: selectedStudy?.slug || ''
    };

    setSubmitting(true);
    setError('');
    try {
      const result = await apiCall('onboarding', 'select_learning_path', selection, 'POST');
      await refresh();
      navigate(result.destination || '/dashboard', { replace: true });
    } catch (selectionError) {
      setError(selectionError?.message || 'Your learning selection could not be saved. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }
  const selectedLevel = catalogue.levels.find((level) => level.id === levelId);
  const selectedGroup = catalogue.groups.find((group) => group.id === groupId);

  return (
    <main className="platform-onboarding" aria-labelledby="learning-setup-title">
      <div className="platform-onboarding__inner platform-onboarding__learning-inner">
        <header className="platform-onboarding__intro">
          <button className="platform-onboarding__back" type="button" onClick={() => navigate('/', { replace: true })}>
            <Icon name="arrow-left" size="sm" />
            Back
          </button>
          <img className="platform-onboarding__learning-art" src="/images/onboarding/learning-path.svg" alt="" aria-hidden="true" width="240" height="180" />
          <h1 className="platform-onboarding__title" id="learning-setup-title">Set up your learning</h1>
          <p className="platform-onboarding__description">
            Choose the country whose curriculum you follow, then select your programme, class or qualification, and subject or course unit.
          </p>
        </header>

        {error && <div className="platform-onboarding__status platform-onboarding__status--error" role="alert">{error}</div>}
        {loading && <div className="platform-onboarding__status" role="status">Loading learning choices…</div>}

        <section className="platform-onboarding__learning-panel" aria-label="Programme or level selection">
            <div className="platform-onboarding__field">
              <label htmlFor="learning-country">Country whose curriculum you want to follow</label>
              <select id="learning-country" value={countryCode} disabled={countryLoading || countrySaving} onChange={async (event) => {
                const previousCountry = countryCode;
                const nextCountry = event.target.value;
                setCountryCode(nextCountry);
                setGroupId('');
                setStudyId('');
                setCatalogue((current) => ({ ...current, groups: [], studies: [], selected_group: undefined }));
                setError('');
                if (!nextCountry) return;
                setCountrySaving(true);
                try {
                  await apiCall('onboarding', 'select_learning_country', { country_code: nextCountry }, 'POST');
                } catch (saveError) {
                  setError(saveError?.message || 'We could not save your learning country.');
                  setCountryCode(previousCountry);
                  return;
                } finally {
                  setCountrySaving(false);
                }
                setLoading(true);
                getRequest('onboarding', 'learning_options', { country_code: nextCountry })
                  .then((result) => {
                    setCatalogue((current) => ({
                      ...current,
                      country: result?.country,
                      levels: result?.levels || [],
                      groups: [],
                      studies: [],
                      selected_group: undefined,
                    }));
                    if (!result?.levels?.some((level) => level.id === levelId)) setLevelId('');
                  })
                  .catch((loadError) => setError(loadError?.message || 'No curriculum could be loaded for this country.'))
                  .finally(() => setLoading(false));
              }}>
                <option value="">Select your learning country</option>
                {countries.map((country) => <option key={country.code} value={country.code}>{country.name}</option>)}
              </select>
            </div>
            {countryCode && catalogue.levels.length === 0 && !loading && <p className="platform-onboarding__status" role="status">A curriculum is not yet available for this country.</p>}
            {requestedLevelId ? (
              <div className="platform-onboarding__selection-summary" aria-live="polite">
                <span>Selected learning area</span>
                <strong>{selectedLevel?.display_name || 'Your selected programme'}</strong>
              </div>
            ) : (
              <div className="platform-onboarding__field">
                <label htmlFor="learning-level">Learning programme</label>
                <select id="learning-level" value={levelId} onChange={(event) => { setLevelId(event.target.value); setGroupId(''); setStudyId(''); }} disabled={!countryCode || loading || countrySaving || catalogue.levels.length === 0}>
                  <option value="">Select a programme</option>
                  {catalogue.levels.map((level) => <option key={level.id} value={level.id}>{level.display_name}</option>)}
                </select>
              </div>
            )}

            <div className="platform-onboarding__field">
              <label htmlFor="learning-group">{selectedLevel?.group_label || 'Class or programme'}</label>
              <select id="learning-group" value={groupId} onChange={(event) => { setGroupId(event.target.value); setStudyId(''); }} disabled={!countryCode || !levelId || loading || catalogue.groups.length === 0}>
                <option value="">Select {selectedLevel?.group_label?.toLowerCase() || 'a class or programme'}</option>
                {catalogue.groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
              </select>
            </div>

            <div className="platform-onboarding__field">
              <label htmlFor="learning-study">{catalogue.study_label || selectedLevel?.unit_label || 'Subject or course unit'}</label>
              <select id="learning-study" value={studyId} onChange={(event) => setStudyId(event.target.value)} disabled={!countryCode || !groupId || loading || catalogue.studies.length === 0}>
                <option value="">Select {catalogue.study_label?.toLowerCase() || selectedLevel?.unit_label?.toLowerCase() || 'a subject or course unit'}</option>
                {catalogue.studies.map((study) => <option key={study.id} value={study.id}>{study.name}</option>)}
              </select>
            </div>

            {selectedLevel && selectedGroup && (
              <div className="platform-onboarding__selection-summary" aria-live="polite">
                <span>Your selection</span>
                <strong>{selectedLevel.display_name} · {selectedGroup.name}{studyId ? ` · ${catalogue.studies.find((study) => study.id === studyId)?.name || ''}` : ''}</strong>
              </div>
            )}

            <div className="platform-onboarding__learning-actions">
              <button className="platform-onboarding__action" type="button" disabled={!countryCode || !levelId || !groupId || !studyId || loading || countrySaving || authLoading || submitting} onClick={saveLearningSetup}>
                {authLoading ? 'Preparing your next step…' : 'Continue to study'} <Icon name="arrow-right" size="sm" />
              </button>
            </div>
        </section>
        {submitting && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/35 px-5" role="status" aria-live="polite">
            <div className="w-full max-w-sm rounded-2xl bg-white p-7 text-center shadow-2xl">
              <span className="mx-auto block h-10 w-10 animate-spin rounded-full border-4 border-primary-100 border-t-primary-700" aria-hidden="true" />
              <h2 className="mt-5 text-lg font-extrabold text-primary-900">Preparing your learning resources</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">Please wait while we organise your curriculum and learning resources.</p>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
