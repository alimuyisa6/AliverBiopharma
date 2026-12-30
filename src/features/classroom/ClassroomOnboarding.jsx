 // pages/ClassroomOnboarding.jsx
import React, { useState, useEffect } from 'react';
import { getClassroomLevels, getClassroomTopics } from '../../api/cachedClient';
import Icon from '../../components/Icon/Icon';

export function ClassroomOnboarding({ onComplete }) {
  const [step, setStep] = useState(1);
  const [levels, setLevels] = useState([]);
  const [loadingLevels, setLoadingLevels] = useState(true);
  const [levelsError, setLevelsError] = useState('');
  const [selectedLevel, setSelectedLevel] = useState(null);
  const [selectedClass, setSelectedClass] = useState(null);
  const [topics, setTopics] = useState([]);
  const [loadingTopics, setLoadingTopics] = useState(false);
  const [topicsError, setTopicsError] = useState('');
  const [selectedTopic, setSelectedTopic] = useState(null);

  useEffect(() => {
    getClassroomLevels().then(setLevels).catch(() => {
      setLevelsError('We couldn’t load the available classroom levels. Refresh the page to try again.');
    }).finally(() => setLoadingLevels(false));
  }, []);

  const handleLevelSelect = (level) => {
    setSelectedLevel(level);
    setSelectedClass(null);
    setSelectedTopic(null);
    setStep(2);
  };

  const handleClassSelect = async (cls) => {
    const className = typeof cls === 'string' ? cls : cls.id;
    setSelectedClass(cls);
    setSelectedTopic(null);
    setStep(3);
    setLoadingTopics(true);
    setTopicsError('');
    setTopics([]);
    try {
      const data = await getClassroomTopics(selectedLevel.key, className);
      setTopics(data || []);
    } catch {
      setTopicsError('We couldn’t load topics for this class. Go back and select the class again to retry.');
    } finally {
      setLoadingTopics(false);
    }
  };

  const handleBack = () => {
    if (step === 3) {
      setSelectedClass(null);
      setSelectedTopic(null);
      setTopics([]);
      setStep(2);
    } else if (step === 2) {
      setSelectedLevel(null);
      setSelectedClass(null);
      setSelectedTopic(null);
      setStep(1);
    }
  };

  const handleJoin = () => {
    if (onComplete) {
      onComplete({
        level: selectedLevel.key,
        class_name: typeof selectedClass === 'string' ? selectedClass : selectedClass.id,
        topic: selectedTopic,
      });
    }
  };

  if (loadingLevels) {
    return <div className="flex min-h-40 items-center justify-center text-primary-700" role="status" aria-label="Loading classroom levels"><Icon name="loading" size="lg" className="animate-spin" /></div>;
  }

  if (levelsError) return <main className="mx-auto flex min-h-[60vh] w-full max-w-3xl items-center justify-center px-4 py-12"><section className="grid gap-3 rounded-2xl border border-border bg-surface p-6" role="alert"><h1 className="text-xl font-bold">Classroom levels unavailable</h1><p className="text-sm leading-6 text-muted">{levelsError}</p><button type="button" className="w-fit rounded-xl bg-primary-700 px-4 py-2 text-sm font-semibold text-white" onClick={() => window.location.reload()}>Refresh page</button></section></main>;

  return (
    <div className="mx-auto min-h-screen w-full max-w-7xl bg-background px-4 py-8 text-foreground sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-white p-4">
        {[1, 2, 3].map((n) => (
          <React.Fragment key={n}>
            <div className={`flex items-center gap-2 rounded-full px-3 py-2 text-sm font-semibold ${step >= n ? "bg-primary-700 text-white" : "bg-background text-slate-500"}`} aria-current={step === n ? "step" : undefined}>
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/20 text-xs font-bold">{n}</span>
              <span className="text-sm font-semibold">{n === 1 ? 'Level' : n === 2 ? 'Class' : 'Topic'}</span>
            </div>
            {n < 3 && <div className="hidden h-px min-w-6 flex-1 bg-border sm:block"></div>}
          </React.Fragment>
        ))}
      </div>

      {step === 1 && (
        <div className="mt-6 rounded-2xl border border-border bg-white p-5 shadow-sm sm:p-7">
          <h3>Select Your Level</h3>
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {levels.map((lvl, i) => (
              <article
                key={lvl.key}
                className={`overflow-hidden rounded-2xl border bg-white shadow-sm transition ${selectedLevel?.key === lvl.key ? "border-primary-500 ring-2 ring-primary-100" : "border-border hover:border-primary-300"}`}
              >
                {lvl.image_url && (
                  <div className="aspect-[16/9] overflow-hidden bg-primary-50">
                    <img src={lvl.image_url} alt={lvl.key} loading="lazy" />
                  </div>
                )}
                <div className="flex min-h-24 items-center gap-3 p-4 text-base font-bold text-primary-950">
                  <Icon name={lvl.icon} size="lg" />
                  <span>{lvl.key}</span>
                </div>
                <button type="button" className="m-4 mt-0 min-h-10 rounded-lg bg-primary-700 px-4 py-2 text-sm font-bold text-white hover:bg-primary-800" onClick={() => handleLevelSelect(lvl)}>Select level</button>
              </article>
            ))}
          </div>
        </div>
      )}

      {step === 2 && selectedLevel && (
        <div className="grid gap-5">
          <button type="button" className="inline-flex min-h-10 w-fit items-center gap-2 rounded-xl border border-border bg-white px-4 py-2 text-sm font-semibold text-primary-800 hover:bg-primary-50" onClick={handleBack}>
            <Icon name="arrowLeft" size="sm" /> Back
          </button>
          <h3 className="text-2xl font-extrabold text-primary-900">Select Your Class</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {selectedLevel.classes.map((cls, i) => {
              const isObj = typeof cls !== 'string';
              const key = isObj ? cls.id : cls;
              const label = isObj ? cls.name : cls;
              const imageUrl = isObj ? cls.image_url : null;
              return (
                <article
                  key={key}
                  className={`overflow-hidden rounded-2xl border bg-white shadow-sm transition ${selectedClass === cls ? "border-primary-500 ring-2 ring-primary-100" : "border-border hover:border-primary-300"}`}
                >
                  {imageUrl && (
                    <div className="aspect-[16/9] overflow-hidden bg-primary-50">
                      <img src={imageUrl} alt={label} loading="lazy" className="h-full w-full object-cover" />
                    </div>
                  )}
                  <div className="flex min-h-24 items-center gap-3 p-4 text-base font-bold text-primary-950">
                    <Icon name={isObj ? cls.icon || "fa-mortar-pestle" : selectedLevel.icon} size="lg" />
                    <span>{label}</span>
                  </div>
                  <button type="button" className="m-4 mt-0 min-h-10 rounded-xl bg-primary-700 px-4 py-2 text-sm font-bold text-white transition hover:bg-primary-800" onClick={() => handleClassSelect(cls)}>Select class</button>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="grid gap-5">
          <button type="button" className="inline-flex min-h-10 w-fit items-center gap-2 rounded-xl border border-border bg-white px-4 py-2 text-sm font-semibold text-primary-800 hover:bg-primary-50" onClick={handleBack}>
            <Icon name="arrowLeft" size="sm" /> Back
          </button>
          <h3 className="text-2xl font-extrabold text-primary-900">Select a Topic</h3>
          {loadingTopics ? (
            <div className="flex min-h-40 items-center justify-center text-primary-700" role="status" aria-label="Loading classroom topics"><Icon name="loading" size="xl" className="animate-spin" /></div>
          ) : topics.length === 0 ? (
            {topicsError ? <p className="rounded-2xl border border-danger-border bg-danger-soft p-6 text-center text-sm text-danger-text" role="alert">{topicsError}</p> : <p className="rounded-2xl border border-dashed border-primary-200 bg-primary-50 p-6 text-center text-sm text-muted" role="status">No topics available for this class.</p>}
          ) : (
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {topics.map((topic) => (
                <article
                  key={topic.id}
                  className={`flex items-center justify-between gap-4 rounded-xl border p-4 transition ${selectedTopic?.id === topic.id ? "border-primary-500 bg-primary-50" : "border-border bg-white hover:border-primary-300"}`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {topic.is_hard_topic ? (
                      <Icon name="warning" size="sm" className="text-warning" />
                    ) : (
                      <Icon name="book" size="sm" className="text-primary-700" />
                    )}
                    <span className="min-w-0 text-sm font-bold text-primary-950">{topic.topic_name}</span>
                    {topic.is_hard_topic && <span className="shrink-0 rounded-full bg-warning-soft px-2 py-1 text-xs font-bold text-text">Hard Topic</span>}
                  </div>
                  <button type="button" className="min-h-9 shrink-0 rounded-lg border border-primary-200 bg-white px-3 py-2 text-xs font-bold text-primary-800 hover:bg-primary-50" onClick={() => setSelectedTopic(topic)}>
                    {selectedTopic?.id === topic.id ? 'Selected' : 'Select topic'}
                  </button>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {selectedTopic && (
        <div className="mt-6 flex justify-end">
          <button type="button" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary-700 px-5 py-3 text-sm font-bold text-white hover:bg-primary-800" onClick={handleJoin}>
            <Icon name="external" size="sm" /> Find Classrooms
          </button>
        </div>
      )}
    </div>
  );
}
