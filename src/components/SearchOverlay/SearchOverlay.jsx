import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import Icon from '../Icon/Icon';
import Spinner from '../Spinner/Spinner';
import { UI } from '../../design-system';
import { globalSearch, searchNotes } from '../../api/client';
import { useLayout } from '../../contexts/LayoutContext';
import DOMPurify from 'dompurify';

const CATEGORIES = [
  { key: 'note', label: 'Notes', icon: 'book-open', path: (item) => `/notes/read?id=${item.id}` },
  { key: 'glossary_term', label: 'Glossary', icon: 'book-open', path: (item) => `/glossary/${item.slug}` },
  { key: 'past_paper', label: 'Past Papers', icon: 'file-lines', path: () => '/past-papers' },
  { key: 'flashcard_deck', label: 'Flashcards', icon: 'layer-group', path: () => '/flashcards' },
  { key: 'curriculum_unit', label: 'Quizzes', icon: 'clipboard-check', path: () => '/quiz' }
];

export default function SearchOverlay({ open, onClose }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef(null);
  const debounceRef = useRef(null);
  const focusTimeoutRef = useRef(null);
  const requestIdRef = useRef(0);
  const shouldReduceMotion = useReducedMotion();
  const navigate = useNavigate();
  const { level, activeGroupId } = useLayout();

  useEffect(() => {
    clearTimeout(focusTimeoutRef.current);

    if (open) {
      focusTimeoutRef.current = setTimeout(() => inputRef.current?.focus(), 150);
    } else {
      requestIdRef.current += 1;
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
      setQuery('');
      setResults(null);
      setLoading(false);
    }

    return () => clearTimeout(focusTimeoutRef.current);
  }, [open]);

  useEffect(() => {
    const handler = (event) => {
      if (event.key === 'Escape') onClose();
    };

    if (open) document.addEventListener('keydown', handler);

    return () => document.removeEventListener('keydown', handler);
  }, [open, onClose]);

  useEffect(() => {
    return () => {
      clearTimeout(debounceRef.current);
      clearTimeout(focusTimeoutRef.current);
    };
  }, []);

  const runSearch = useCallback((value) => {
    clearTimeout(debounceRef.current);

    const requestId = ++requestIdRef.current;

    if (value.trim().length < 2) {
      setResults(null);
      setLoading(false);
      return;
    }

    setLoading(true);

    debounceRef.current = setTimeout(async () => {
      const trimmedQuery = value.trim();

      try {
        const [globalResults, noteResults] = await Promise.allSettled([
          globalSearch(trimmedQuery, activeGroupId ? { group_id: activeGroupId } : {}),
          searchNotes(trimmedQuery, 20)
        ]);

        const globalData = globalResults.status === 'fulfilled' ? globalResults.value : { results: [] };
        const otherResults = (globalData.results || []).filter(
          (item) => item.type !== 'note'
        );

        const fullTextNotes = noteResults.status === 'fulfilled'
          ? noteResults.value.map((note) => ({
              type: 'note',
              id: note.id,
              title: note.title,
              preview: note.snippet || note.content_preview || '',
              slug: note.slug,
              read_time: note.read_time,
              word_count: note.word_count
            }))
          : [];

        const mergedResults = [...otherResults, ...fullTextNotes];

        if (requestId === requestIdRef.current) setResults({ results: mergedResults });
      } catch {
        if (requestId === requestIdRef.current) setResults(null);
      } finally {
        if (requestId === requestIdRef.current) setLoading(false);
      }
    }, 350);
  }, [activeGroupId]);

  function handleChange(event) {
    setQuery(event.target.value);
    runSearch(event.target.value);
  }

  function handleResultClick(url) {
    onClose();
    navigate(url);
  }

  const hasResults = CATEGORIES.some((category) => results?.results?.some((item) => item.type === category.key));

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="relative z-30 mx-auto w-full max-w-7xl border-b border-border bg-surface px-3 py-3 shadow-lg sm:px-6 sm:py-4"
          initial={shouldReduceMotion ? false : { opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={shouldReduceMotion ? undefined : { opacity: 0, y: -20 }}
          transition={{ duration: shouldReduceMotion ? 0 : 0.2 }}
        >
          <div role="search" aria-label="Search learning resources" className="flex w-full items-center gap-2 rounded-2xl border border-border bg-background p-2 shadow-inner">
            <Icon name="search" size="sm" className="shrink-0 text-muted" />
            <input
              ref={inputRef}
              type="text"
              aria-label="Search learning resources"
              className={`${UI.inputBase} border-border text-base`}
              placeholder={`Search ${level?.display_name || ''} resources...`}
              value={query}
              onChange={handleChange}
            />
            <button className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-text transition hover:bg-background focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600" onClick={onClose} aria-label="Close search" type="button">
              <Icon name="close" size="sm" />
            </button>
          </div>

          {loading && (
            <div className="mt-3 flex min-h-16 items-center justify-center rounded-xl border border-border bg-surface p-4" role="status" aria-label="Searching resources">
              <Spinner size="sm" />
            </div>
          )}

          {!loading && hasResults && (
            <div className="mt-3 max-h-[65vh] overflow-y-auto rounded-2xl border border-border bg-surface p-3 shadow-sm sm:p-4" aria-live="polite">
              {CATEGORIES.map((category) => {
                const items = results.results.filter((item) => item.type === category.key);

                if (!items.length) return null;

                return (
                  <div key={category.key} className="mb-3 last:mb-0">
                    <div className="mb-2 px-2 text-xs font-bold uppercase tracking-wider text-muted">{category.label}</div>

                    {items.map((item, idx) => (
                      <button
                        key={item.id ?? item.slug ?? `${category.key}-${idx}`}
                        className="flex w-full items-center gap-3 rounded-xl p-3 text-left transition hover:bg-primary-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600" type="button"
                        onClick={() => handleResultClick(category.path(item))}
                      >
                        <Icon name={category.icon === 'dna' ? 'microscope' : category.icon} className="h-5 w-5 shrink-0 text-primary-700" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold text-text">{item.title}</div>
                          {item.preview && (
                            <div
                              className="mt-1 line-clamp-2 text-sm leading-5 text-muted"
                              dangerouslySetInnerHTML={{
                                __html: DOMPurify.sanitize(item.preview)
                              }}
                            />
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          )}

          {!loading && query.length >= 2 && !hasResults && (
            <div className="mt-3">
              <div className="rounded-xl bg-background px-4 py-6 text-center text-sm text-muted" role="status">No results for "{query}"</div>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
