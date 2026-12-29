import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { getRequest, apiCall } from '../../api/client';
import { useAuth } from '../../contexts/AuthContext';
import { Icon } from '../../design-system';

export default function PlatformLearningSelection() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [catalogue, setCatalogue] = useState({ levels: [], groups: [], studies: [] });
  const [countries, setCountries] = useState([]);
  const [countryCode, setCountryCode] = useState('');
  const [countryLoading, setCountryLoading] = useState(true);
  const [countrySaving, setCountrySaving] = useState(false);
  const [levelId, setLevelId] = useState('');
  const [groupId, setGroupId] = useState('');
  const [studyId, setStudyId] = useState('');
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
        const savedCountry = options?.country?.code || '';
        setCountryCode(savedCountry);
        setCatalogue(options || { levels: [], groups: [], studies: [] });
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
    setGroupId('');
    setStudyId('');
    setCatalogue((current) => ({ ...current, groups: [], studies: [], study_label: undefined, selected_level: undefined, selected_group: undefined }));
    setLoading(true);
    setError('');

    getRequest('onboarding', 'learning_options', { level_id: levelId, country_code: countryCode })
      .then((result) => {
        if (active) setCatalogue((current) => ({ ...current, ...result }));
      })
      .catch(() => {
        if (active) setError('We could not load the available classes or programmes.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [levelId, countryCode]);

  useEffect(() => {
    if (!levelId || !groupId) {
      setCatalogue((current) => ({ ...current, studies: [] }));
      return undefined;
    }

    let active = true;
    setStudyId('');
    setCatalogue((current) => ({ ...current, studies: [] }));
    setLoading(true);
    setError('');

    getRequest('onboarding', 'learning_options', { level_id: levelId, group_id: groupId, country_code: countryCode })
      .then((result) => {
        if (active) setCatalogue((current) => ({ ...current, ...result }));
      })
      .catch(() => {
        if (active) setError('We could not load the available subjects or course units.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [levelId, groupId, countryCode]);

  async function continueToRegistration() {
    const selectedStudy = catalogue.studies.find((study) => study.id === studyId);
    const selection = {
      country_code: countryCode,
      level_id: levelId,
      group_id: groupId,
      unit_id: studyId,
      study_slug: selectedStudy?.slug || ''
    };

    if (isAuthenticated) {
      setSubmitting(true);
      setError('');
      try {
        const result = await apiCall('onboarding', 'select_learning_path', selection, 'POST');
        const returnTo = location.state?.from
          ? `${location.state.from.pathname}${location.state.from.search || ''}${location.state.from.hash || ''}`
          : result.destination;
        navigate(returnTo, { replace: true });
      } catch (selectionError) {
        setError(selectionError?.message || 'Your learning selection could not be saved. Please try again.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const params = new URLSearchParams({
      journey: 'learn',
      ...selection,
      ...(new URLSearchParams(location.search).get('ref') || location.state?.referralCode
        ? { ref: new URLSearchParams(location.search).get('ref') || location.state.referralCode }
        : {})
    });
    navigate(`/register?${params.toString()}`, { state: location.state });
  }
  const selectedLevel = catalogue.levels.find((level) => level.id === levelId);
  const selectedGroup = catalogue.groups.find((group) => group.id === groupId);

  return (
    <main className="platform-onboarding" aria-labelledby="platform-learning-title">
      <div className="platform-onboarding__inner platform-onboarding__learning-inner">
        <header className="platform-onboarding__intro">
          <button className="platform-onboarding__back" type="button" onClick={() => navigate('/dashboard', { replace: true })}>
            <Icon name="arrow-left" size="sm" />
            Back
          </button>
          <img className="platform-onboarding__learning-art" src="/images/onboarding/learning-path.svg" alt="" aria-hidden="true" width="240" height="180" />
          <h1 className="platform-onboarding__title" id="platform-learning-title">Set up your learning</h1>
          <p className="platform-onboarding__description">
            Choose the country whose curriculum you follow, then select your programme, class or qualification, and subject or course unit.
          </p>
        </header>

        {error && <div className="platform-onboarding__status platform-onboarding__status--error" role="alert">{error}</div>}
        {loading && <div className="platform-onboarding__status" role="status">Loading learning choices…</div>}

        {!error && (
          <section className="platform-onboarding__learning-panel" aria-label="Programme or level selection">
            <div className="platform-onboarding__field">
              <label htmlFor="learning-country">Country whose curriculum you want to follow</label>
              <select id="learning-country" value={countryCode} disabled={countryLoading || countrySaving} onChange={async (event) => {
                const nextCountry = event.target.value;
                setCountryCode(nextCountry);
                setLevelId('');
                setGroupId('');
                setStudyId('');
                setCatalogue({ levels: [], groups: [], studies: [] });
                setError('');
                if (!nextCountry) return;
                if (isAuthenticated) {
                  setCountrySaving(true);
                  try {
                    await apiCall('onboarding', 'select_learning_country', { country_code: nextCountry }, 'POST');
                  } catch (saveError) {
                    setError(saveError?.message || 'We could not save your learning country.');
                    setCountryCode('');
                  } finally { setCountrySaving(false); }
                }
                setLoading(true);
                getRequest('onboarding', 'learning_options', { country_code: nextCountry })
                  .then((result) => setCatalogue(result || { levels: [], groups: [], studies: [] }))
                  .catch((loadError) => setError(loadError?.message || 'No curriculum could be loaded for this country.'))
                  .finally(() => setLoading(false));
              }}>
                <option value="">Select your learning country</option>
                {countries.map((country) => <option key={country.code} value={country.code}>{country.name}</option>)}
              </select>
            </div>
            {countryCode && catalogue.levels.length === 0 && !loading && <p className="platform-onboarding__status" role="status">A curriculum is not yet available for this country.</p>}
            <div className="platform-onboarding__field">
              <label htmlFor="learning-level">Learning programme</label>
              <select id="learning-level" value={levelId} onChange={(event) => setLevelId(event.target.value)} disabled={!countryCode || loading || countrySaving || catalogue.levels.length === 0}>
                <option value="">Select a programme</option>
                {catalogue.levels.map((level) => <option key={level.id} value={level.id}>{level.display_name}</option>)}
              </select>
            </div>

            <div className="platform-onboarding__field">
              <label htmlFor="learning-group">{selectedLevel?.group_label || 'Class or programme'}</label>
              <select id="learning-group" value={groupId} onChange={(event) => setGroupId(event.target.value)} disabled={!countryCode || !levelId || loading || catalogue.groups.length === 0}>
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
              <button className="platform-onboarding__action" type="button" disabled={!countryCode || !levelId || !groupId || !studyId || loading || countrySaving || authLoading || submitting} onClick={continueToRegistration}>
                {authLoading ? 'Preparing your next step…' : isAuthenticated ? 'Continue to study' : 'Continue'} <Icon name="arrow-right" size="sm" />
              </button>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
