import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import DOMPurify from 'dompurify';
import { useLayout } from '../contexts/LayoutContext';
import {
  getNoteDetail,
  getNoteLearningThread,
  getNoteLearningThreads,
  saveNoteLearningExchange,
  streamAIAssistant
} from '../api/client';
import Spinner from '../components/Spinner/Spinner';
import EmptyState from '../components/EmptyState/EmptyState';
import { Icon, UI } from '../design-system';

function levelKey(level) {
  const value = typeof level === 'string'
    ? level
    : level?.slug || level?.id || level?.key || level?.name || '';
  return String(value).toLowerCase();
}

function noteText(html) {
  const safeHtml = DOMPurify.sanitize(String(html || ''), { USE_PROFILES: { html: true } });
  const element = document.createElement('div');
  element.innerHTML = safeHtml;
  return (element.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 5000);
}

export default function NoteLearningExplanation() {
  const [searchParams] = useSearchParams();
  const threadId = searchParams.get('id');
  const requestedReturnTo = searchParams.get('return_to') || '';
  const returnToLesson = requestedReturnTo.startsWith('/') && !requestedReturnTo.startsWith('//') ? requestedReturnTo : '';
  const { level } = useLayout();
  const [thread, setThread] = useState(null);
  const [history, setHistory] = useState([]);
  const [noteTitle, setNoteTitle] = useState('Your note');
  const [noteContext, setNoteContext] = useState('');
  const [noteContextLoaded, setNoteContextLoaded] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [streaming, setStreaming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const bodyRef = useRef(null);
  const abortRef = useRef(null);
  const initialRequestStarted = useRef(false);

  const levelName = useMemo(() => levelKey(level), [level]);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        if (!threadId) {
          const historyResult = await getNoteLearningThreads(50);
          if (!mounted) return;
          setHistory(Array.isArray(historyResult?.threads) ? historyResult.threads : []);
          return;
        }
        const result = await getNoteLearningThread(threadId);
        if (!mounted) return;
        const savedThread = result?.thread;
        if (!savedThread?.id) throw new Error("We couldn’t find this learning explanation.");
        setThread(savedThread);
        setNoteTitle(result.note_title || 'Your note');
        setMessages((savedThread.messages || []).map((message, index) => ({
          id: `saved-${index}`,
          role: message.role,
          content: message.content
        })));
        const note = await getNoteDetail(savedThread.note_id);
        if (!mounted) return;
        setNoteContext(noteText(note?.content));
        setNoteContextLoaded(true);
      } catch (loadError) {
        if (mounted) setError(loadError?.message || "We couldn't load this explanation. Please try again.");
      } finally {
        if (mounted) setLoading(false);
      }
    }
    load();
    return () => {
      mounted = false;
      abortRef.current?.abort();
    };
  }, [threadId]);

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
  }, [messages]);

  useEffect(() => {
    if (
      !thread
      || !noteContextLoaded
      || thread.explanation
      || messages.length !== 1
      || messages[0]?.role !== 'user'
      || streaming
      || initialRequestStarted.current
    ) return;

    initialRequestStarted.current = true;
    sendMessage(null, true);
  }, [thread, noteContextLoaded, messages, streaming]);

  async function sendMessage(event, initial = false) {
    event?.preventDefault();
    const content = input.trim();
    if ((!initial && !content) || streaming || !thread) return;

    setError('');
    if (!initial) setInput('');
    const userMessage = { id: `user-${Date.now()}`, role: 'user', content };
    const assistantMessage = { id: `assistant-${Date.now()}`, role: 'assistant', content: '' };
    const conversation = initial ? messages : [...messages, userMessage];
    setMessages([...conversation, assistantMessage]);
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const answer = await streamAIAssistant(conversation, {
        level: levelName,
        mode: 'learn',
        pageContext: `Note explanation: ${noteTitle}`,
        noteContext,
        signal: controller.signal,
        onChunk: (_chunk, fullText) => {
          setMessages((current) => current.map((message) =>
            message.id === assistantMessage.id ? { ...message, content: fullText } : message
          ));
        }
      });

      const completedMessages = [...conversation, {
        ...assistantMessage,
        content: answer
      }];
      setMessages(completedMessages);
      setSaving(true);
      await saveNoteLearningExchange(
        thread.id,
        completedMessages.slice(-20).map(({ role, content: messageContent }) => ({
          role,
          content: messageContent
        }))
      );
      setThread((current) => ({
        ...current,
        messages: completedMessages.slice(-20).map(({ role, content: messageContent }) => ({
          role,
          content: messageContent
        })),
        explanation: answer,
        status: 'answered'
      }));
    } catch (sendError) {
      if (sendError?.name !== 'AbortError') {
        setError(sendError?.message || "We couldn't save your explanation. Please try again.");
      }
    } finally {
      setSaving(false);
      setStreaming(false);
    }
  }

  if (loading) return <div className="flex min-h-[55vh] items-center justify-center bg-background px-4 py-16"><Spinner size="lg" /></div>;

  if (!threadId) {
    return (
      <section className="min-h-screen w-full bg-background">
        <div className={UI.page}>
          <header className="mb-8 border-b border-border pb-7">
            <Link to="/notes" className="mb-6 inline-flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-primary-800 no-underline transition hover:bg-primary-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600">
              <Icon name="arrowLeft" size="sm" />
              <span>Back to study notes</span>
            </Link>
            <div className="flex flex-wrap items-start justify-between gap-5">
              <div className="flex min-w-0 items-start gap-4">
                <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary-800 text-white">
                  <Icon name="history" size="xl" />
                </span>
                <div className="min-w-0">
                  <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-primary-950 sm:text-4xl">Your learning history</h1>
                  <p className="mt-3 max-w-2xl text-base leading-7 text-slate-600">Return here to revisit questions you asked about a study note.</p>
                </div>
              </div>
              {history.length > 0 && (
                <span className="inline-flex min-h-9 items-center gap-2 rounded-full border border-primary-200 bg-white px-3 py-1.5 text-sm font-semibold text-primary-900">
                  <Icon name="messageSquareText" size="sm" />
                  {history.length} {history.length === 1 ? 'saved question' : 'saved questions'}
                </span>
              )}
            </div>
          </header>
          {error && (
            <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-900" role="alert">
              {error}
            </div>
          )}
          {!error && history.length === 0 && (
            <EmptyState
              icon="history"
              title="No saved explanations yet"
              description="Need help understanding a study note? Ask your question at the end of the note. Your saved explanation will appear here."
              action={<Link to="/notes" className={UI.primaryButton}>Browse study notes <Icon name="arrowRight" size="sm" /></Link>}
            />
          )}
          {history.length > 0 && (
            <div className="grid gap-3 sm:gap-4">
              {history.map((item) => {
                const updatedAt = item.updated_at ? new Date(item.updated_at) : null;
                const updatedLabel = updatedAt && !Number.isNaN(updatedAt.getTime()) ? updatedAt.toLocaleString() : 'Recently updated';
                return (
                  <article className="grid min-w-0 gap-4 rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-primary-200 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-6 sm:p-5" key={item.id}>
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary-50 text-secondary-800">
                        <Icon name="messageSquareText" size="lg" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="break-words text-base font-bold leading-6 text-primary-950 sm:text-lg">{item.learner_question || 'Saved study question'}</h2>
                        {item.explanation && <p className="mt-2 line-clamp-2 text-sm leading-6 text-slate-600">{item.explanation.slice(0, 260)}{item.explanation.length > 260 ? '…' : ''}</p>}
                        <p className="mt-3 inline-flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
                          <Icon name="calendarClock" size="xs" />
                          <span>Last updated <time dateTime={updatedAt && !Number.isNaN(updatedAt.getTime()) ? updatedAt.toISOString() : undefined}>{updatedLabel}</time></span>
                        </p>
                      </div>
                    </div>
                    <Link className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-primary-200 bg-primary-50 px-3 py-2 text-sm font-bold text-primary-900 no-underline transition hover:border-primary-400 hover:bg-primary-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 sm:w-auto sm:whitespace-nowrap" to={`/learning/explanation?id=${encodeURIComponent(item.id)}`}>
                      <span>View explanation</span>
                      <Icon name="arrowUpRight" size="sm" />
                    </Link>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>
    );
  }

  if (error && !thread) {
    return (
      <section className={UI.narrowPage}>
        <div className={`${UI.card} mb-6 p-5 sm:p-7`}>
          <h1 className={UI.pageTitleHeading}>Explanation unavailable</h1>
          <p role="alert">{error}</p>
          <Link to="/learning/explanation">Back to learning history</Link>
        </div>
      </section>
    );
  }

  return (
    <section className={UI.narrowPage}>
      <header className={UI.narrowPageHeader}>
        
        
        <h1 className={UI.pageTitleHeading}>{noteTitle}</h1>
        <p className={UI.pageTitleDescription}>Your question and explanation are saved here, so you can continue where you left off.</p>
      </header>

      <div className={`${UI.card} mb-6 p-5 sm:p-7`}>
        <div className="grid max-h-[60vh] min-h-48 gap-4 overflow-y-auto rounded-xl bg-slate-50 p-4 sm:p-6" ref={bodyRef} aria-live="polite">
          {messages.map((message) => (
            <article
              key={message.id}
              data-message-id={message.id}
              className={`max-w-[92%] rounded-2xl border p-4 shadow-sm sm:max-w-[85%] ${message.role === 'user' ? 'ml-auto border-primary-200 bg-primary-50 text-primary-950' : 'mr-auto border-border bg-white text-slate-800'}`}
            >
              <strong>{message.role === 'user' ? 'Your question' : 'AI tutor'}</strong>
              <div className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 sm:text-base">{message.content || (streaming ? 'Preparing an explanation…' : '')}</div>
            </article>
          ))}
          {messages.length === 0 && <p>What would you like explained from this note?</p>}
        </div>

        {error && <p className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-900" role="alert">{error}</p>}
        {saving && <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-900" role="status">Saving your explanation…</p>}

        <form className="mt-6 grid gap-3" onSubmit={sendMessage}>
          <label htmlFor="note-learning-followup" className="text-sm font-bold text-primary-950">Ask another question</label>
          <textarea
            id="note-learning-followup"
            value={input}
            onChange={(event) => setInput(event.target.value.slice(0, 2000))}
            maxLength={2000}
            rows={3}
            placeholder="What would you like your AI tutor to explain further?"
            disabled={streaming}
           className={`${UI.inputBase} min-h-32 resize-y text-sm leading-6`} />
          <button type="submit" disabled={!input.trim() || streaming || saving} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary-700 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-primary-800 disabled:cursor-not-allowed disabled:opacity-50">
            {streaming ? 'Writing your explanation…' : 'Ask AI tutor'}
          </button>
        </form>
      </div>

      <nav className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6" aria-label="Note navigation">
        {returnToLesson && (
          <Link to={returnToLesson} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-primary-200 bg-white px-4 py-2.5 text-sm font-bold text-primary-800 no-underline transition hover:bg-primary-50">
            <svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none">
              <path d="M12.5 4.5 7 10l5.5 5.5M7.5 10H17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>Return to lesson</span>
          </Link>
        )}
        <Link
          to={'/notes/read?id=' + encodeURIComponent(thread.note_id) + (returnToLesson ? '&return_to=' + encodeURIComponent(returnToLesson) : '')}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-primary-200 bg-white px-4 py-2.5 text-sm font-bold text-primary-800 no-underline transition hover:bg-primary-50"
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none">
            <path d="M12.5 4.5 7 10l5.5 5.5M7.5 10H17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>Back to note</span>
        </Link>
      </nav>
    </section>
  );
}
