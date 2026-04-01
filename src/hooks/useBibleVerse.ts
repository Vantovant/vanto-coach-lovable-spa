import { useState, useEffect, useCallback } from 'react';
import { fetchBiblePassage, fetchMultiplePassages, type BiblePassage, type BibleLookupResult } from '@/lib/bible/api';

export interface UseBibleVerseReturn {
  passage: BiblePassage | null;
  isLoading: boolean;
  error: string | null;
  refetch: () => void;
}

export interface UseBibleVersesReturn {
  passages: Map<string, BiblePassage | null>;
  isLoading: boolean;
  errors: Map<string, string>;
  refetch: () => void;
}

export function useBibleVerse(
  reference: string | null,
  translation: string = 'kjv'
): UseBibleVerseReturn {
  const [passage, setPassage] = useState<BiblePassage | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchVerse = useCallback(async () => {
    if (!reference) {
      setPassage(null);
      setError(null);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const result = await fetchBiblePassage(reference, translation);
      if (result.success && result.passage) {
        setPassage(result.passage);
        setError(null);
      } else {
        setPassage(null);
        setError(result.error || 'Failed to load verse');
      }
    } catch {
      setPassage(null);
      setError('Failed to load verse');
    } finally {
      setIsLoading(false);
    }
  }, [reference, translation]);

  useEffect(() => {
    fetchVerse();
  }, [fetchVerse]);

  return { passage, isLoading, error, refetch: fetchVerse };
}

export function useBibleVerses(
  references: string[],
  translation: string = 'kjv'
): UseBibleVersesReturn {
  const [passages, setPassages] = useState<Map<string, BiblePassage | null>>(new Map());
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState<Map<string, string>>(new Map());

  const fetchVerses = useCallback(async () => {
    if (!references || references.length === 0) {
      setPassages(new Map());
      setErrors(new Map());
      return;
    }

    setIsLoading(true);

    try {
      const results = await fetchMultiplePassages(references, translation);
      const newPassages = new Map<string, BiblePassage | null>();
      const newErrors = new Map<string, string>();

      for (const [ref, result] of results.entries()) {
        if (result.success && result.passage) {
          newPassages.set(ref, result.passage);
        } else {
          newPassages.set(ref, null);
          newErrors.set(ref, result.error || 'Failed to load');
        }
      }

      setPassages(newPassages);
      setErrors(newErrors);
    } catch {
      const newErrors = new Map<string, string>();
      references.forEach(ref => newErrors.set(ref, 'Failed to load'));
      setErrors(newErrors);
    } finally {
      setIsLoading(false);
    }
  }, [references.join(','), translation]);

  useEffect(() => {
    fetchVerses();
  }, [fetchVerses]);

  return { passages, isLoading, errors, refetch: fetchVerses };
}
