import { useState, useRef, useCallback, useEffect } from 'react';

/* ------------------------------------------------------------------ */
/*  Type declarations for the Web Speech API                          */
/* ------------------------------------------------------------------ */

interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResult {
  readonly length: number;
  item(index: number): SpeechRecognitionAlternative;
  [index: number]: SpeechRecognitionAlternative;
  isFinal: boolean;
}

interface SpeechRecognitionResultList {
  readonly length: number;
  item(index: number): SpeechRecognitionResult;
  [index: number]: SpeechRecognitionResult;
}

interface SpeechRecognitionEvent extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultList;
}

interface SpeechRecognitionErrorEvent extends Event {
  readonly error:
    | 'no-speech'
    | 'aborted'
    | 'audio-capture'
    | 'network'
    | 'not-allowed'
    | 'service-not-allowed'
    | 'bad-grammar'
    | 'language-not-supported';
  readonly message: string;
}

interface SpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onend: ((this: SpeechRecognition, ev: Event) => void) | null;
  onerror: ((this: SpeechRecognition, ev: SpeechRecognitionErrorEvent) => void) | null;
  onresult: ((this: SpeechRecognition, ev: SpeechRecognitionEvent) => void) | null;
  onstart: ((this: SpeechRecognition, ev: Event) => void) | null;
  start(): void;
  stop(): void;
}

interface SpeechRecognitionConstructor {
  new (): SpeechRecognition;
  prototype: SpeechRecognition;
}

declare global {
  interface Window {
    SpeechRecognition: SpeechRecognitionConstructor;
    webkitSpeechRecognition: SpeechRecognitionConstructor;
  }
}

/* ------------------------------------------------------------------ */
/*  Public types                                                      */
/* ------------------------------------------------------------------ */

export type LiveSpeechPreviewStatus =
  | 'idle'
  | 'listening'
  | 'paused'
  | 'stopped'
  | 'unsupported'
  | 'failed';

export interface UseLiveSpeechPreviewReturn {
  supported: boolean;
  previewStatus: LiveSpeechPreviewStatus;
  interimText: string;
  committedText: string;
  error: string | null;
  startPreview: () => void;
  stopPreview: () => void;
  pausePreview: () => void;
  resumePreview: () => void;
  resetPreview: () => void;
}

interface LiveSpeechPreviewOptions {
  language?: string;
  continuous?: boolean;
  interimResults?: boolean;
  maxAlternatives?: number;
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                           */
/* ------------------------------------------------------------------ */

function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android/i.test(navigator.userAgent);
}

function normalizeSpeechSegment(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

/**
 * Substring-delta dedup: if the new text starts with the previous commit,
 * only keep the new portion.
 */
function deduplicateDelta(lastCommitted: string, incoming: string): string {
  const normalized = normalizeSpeechSegment(incoming);
  if (!normalized) return '';
  if (!lastCommitted) return normalized;
  if (normalized === lastCommitted) return '';
  if (lastCommitted && normalized.startsWith(lastCommitted)) {
    return normalizeSpeechSegment(normalized.slice(lastCommitted.length));
  }
  return normalized;
}

/* ------------------------------------------------------------------ */
/*  Wake Lock helpers                                                 */
/* ------------------------------------------------------------------ */

let wakeLockSentinel: WakeLockSentinel | null = null;

async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator) {
      wakeLockSentinel = await navigator.wakeLock.request('screen');
    }
  } catch {
    // Wake Lock not available or denied — non-critical
  }
}

function releaseWakeLock() {
  wakeLockSentinel?.release();
  wakeLockSentinel = null;
}

/* ------------------------------------------------------------------ */
/*  Hook                                                              */
/* ------------------------------------------------------------------ */

export function useLiveSpeechPreview(
  options: LiveSpeechPreviewOptions = {}
): UseLiveSpeechPreviewReturn {
  const {
    language = 'en-US',
    interimResults = true,
    maxAlternatives = 1,
  } = options;

  const [previewStatus, setPreviewStatus] = useState<LiveSpeechPreviewStatus>('idle');
  const [interimText, setInterimText] = useState('');
  const [committedText, setCommittedText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [supported, setSupported] = useState(true);

  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const shouldContinueRef = useRef(false);
  const isPausedRef = useRef(false);
  const committedTextRef = useRef('');
  const interimTextRef = useRef('');
  const lastCommittedSegmentRef = useRef('');
  const committedIndicesRef = useRef(new Set<number>());
  const restartTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noResultTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isAndroidRef = useRef(false);

  /* ---- Detect platform & API support ---- */
  useEffect(() => {
    isAndroidRef.current = isAndroidDevice();
    const speechApi = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!speechApi) {
      setSupported(false);
      setPreviewStatus('unsupported');
      setError('Speech recognition is not supported in this browser. Try Chrome or Edge.');
    }
  }, []);

  /* ---- Tab visibility guard (critical for Android) ---- */
  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden && shouldContinueRef.current) {
        shouldContinueRef.current = false;
        try { recognitionRef.current?.stop(); } catch {}
        setPreviewStatus('stopped');
        setInterimText('');
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  const clearRestartTimeout = useCallback(() => {
    if (restartTimeoutRef.current) {
      clearTimeout(restartTimeoutRef.current);
      restartTimeoutRef.current = null;
    }
  }, []);

  /* ---- Factory: create a fresh SpeechRecognition instance ---- */
  const createRecognition = useCallback((): SpeechRecognition | null => {
    const SpeechApi = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechApi) return null;

    const recognition = new SpeechApi();
    recognition.lang = language;
    // KEY FIX: Android breaks with continuous=true — use false + auto-restart
    recognition.continuous = !isAndroidRef.current;
    recognition.interimResults = interimResults;
    recognition.maxAlternatives = maxAlternatives;

    recognition.onstart = () => {
      console.log('[SpeechRecognition] onstart', { isAndroid: isAndroidRef.current, continuous: recognition.continuous });
      setPreviewStatus('listening');
      setError(null);

      // No-results timeout: warn after 8s of silence
      if (noResultTimeoutRef.current) clearTimeout(noResultTimeoutRef.current);
      noResultTimeoutRef.current = setTimeout(() => {
        if (shouldContinueRef.current && !isPausedRef.current) {
          setError('No speech detected. Please speak closer to the microphone or check permissions.');
          console.log('[SpeechRecognition] no-results timeout fired after 8s');
        }
      }, 8000);
    };

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      // Clear no-results timeout on first result
      if (noResultTimeoutRef.current) {
        clearTimeout(noResultTimeoutRef.current);
        noResultTimeoutRef.current = null;
      }
      setError(null);

      let newFinal = '';
      let latestInterim = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result[0].transcript;

        if (result.isFinal) {
          // Index-based dedup: only process each index once per session
          if (!committedIndicesRef.current.has(i)) {
            committedIndicesRef.current.add(i);
            newFinal += transcript;
          }
        } else {
          latestInterim = transcript;
        }
      }

      // Process final text through delta dedup
      if (newFinal) {
        const normalized = normalizeSpeechSegment(newFinal);
        const delta = deduplicateDelta(lastCommittedSegmentRef.current, normalized);

        if (delta) {
          lastCommittedSegmentRef.current = normalized;
          const prev = committedTextRef.current;
          const next = prev ? `${prev} ${delta}` : delta;
          committedTextRef.current = next;
          setCommittedText(next);
        }
      }

      // Update interim text
      interimTextRef.current = latestInterim;
      setInterimText(latestInterim ? normalizeSpeechSegment(latestInterim) : '');

      console.log('[onresult]', {
        interim: latestInterim,
        newFinal,
        committed: committedTextRef.current,
      });
    };

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      console.log('[SpeechRecognition] onerror', event.error);

      // Non-fatal errors — let auto-restart handle them
      if (event.error === 'no-speech' || event.error === 'aborted') {
        return;
      }

      clearRestartTimeout();

      switch (event.error) {
        case 'audio-capture':
          setError('No microphone found. Please check your audio input.');
          setPreviewStatus('failed');
          break;
        case 'not-allowed':
          setError('Microphone access denied. Please allow microphone access in your browser settings.');
          setPreviewStatus('failed');
          break;
        case 'network':
          setError('Network error occurred. Please check your connection.');
          setPreviewStatus('failed');
          break;
        default:
          setError(`Speech recognition error: ${event.error}`);
          setPreviewStatus('failed');
      }
    };

    recognition.onend = () => {
      console.log('[SpeechRecognition] onend', {
        shouldContinue: shouldContinueRef.current,
        isPaused: isPausedRef.current,
        isAndroid: isAndroidRef.current,
      });

      if (shouldContinueRef.current && !isPausedRef.current) {
        // Restart delay: 400ms on Android (mic release is slower), 250ms on desktop
        const delay = isAndroidRef.current ? 400 : 250;

        restartTimeoutRef.current = setTimeout(() => {
          if (!shouldContinueRef.current || isPausedRef.current) return;

          // Clear index tracking — new session resets indices to 0
          committedIndicesRef.current.clear();

          const next = createRecognition();
          if (next) {
            recognitionRef.current = next;
            try {
              next.start();
              console.log('[onend] restarted after', delay, 'ms');
            } catch {
              setPreviewStatus('stopped');
            }
          }
        }, delay);
      } else if (!isPausedRef.current) {
        setPreviewStatus('stopped');
      }
    };

    return recognition;
  }, [clearRestartTimeout, interimResults, language, maxAlternatives]);

  /* ---- Public API ---- */

  const startPreview = useCallback(() => {
    if (!supported) {
      setError('Live transcription is not supported in this browser.');
      return;
    }

    clearRestartTimeout();
    setError(null);
    setInterimText('');
    setCommittedText('');
    committedTextRef.current = '';
    interimTextRef.current = '';
    lastCommittedSegmentRef.current = '';
    committedIndicesRef.current.clear();
    isPausedRef.current = false;
    shouldContinueRef.current = true;

    void requestWakeLock();

    const recognition = createRecognition();
    recognitionRef.current = recognition;

    if (recognition) {
      try {
        recognition.start();
      } catch {
        setError('Failed to start live preview. Please try again.');
        setPreviewStatus('failed');
      }
    }
  }, [clearRestartTimeout, createRecognition, supported]);

  const stopPreview = useCallback(() => {
    shouldContinueRef.current = false;
    isPausedRef.current = false;
    clearRestartTimeout();
    releaseWakeLock();

    // Android safety net: commit any pending interim text
    const pendingInterim = interimTextRef.current;
    if (pendingInterim && pendingInterim.length > 3) {
      const normalized = normalizeSpeechSegment(pendingInterim);
      const delta = deduplicateDelta(lastCommittedSegmentRef.current, normalized);
      if (delta) {
        lastCommittedSegmentRef.current = normalized;
        const prev = committedTextRef.current;
        const next = prev ? `${prev} ${delta}` : delta;
        committedTextRef.current = next;
        setCommittedText(next);
      }
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
    }

    setPreviewStatus('stopped');
    setInterimText('');
  }, [clearRestartTimeout]);

  const pausePreview = useCallback(() => {
    isPausedRef.current = true;
    shouldContinueRef.current = false;
    clearRestartTimeout();

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
    }

    setPreviewStatus('paused');
    setInterimText('');
  }, [clearRestartTimeout]);

  const resumePreview = useCallback(() => {
    if (!supported) return;

    clearRestartTimeout();
    isPausedRef.current = false;
    shouldContinueRef.current = true;
    committedIndicesRef.current.clear();

    void requestWakeLock();

    const recognition = createRecognition();
    recognitionRef.current = recognition;

    if (recognition) {
      try {
        recognition.start();
      } catch {
        setError('Failed to resume live preview. Please try again.');
        setPreviewStatus('failed');
      }
    }
  }, [clearRestartTimeout, createRecognition, supported]);

  const resetPreview = useCallback(() => {
    clearRestartTimeout();
    releaseWakeLock();
    setInterimText('');
    setCommittedText('');
    committedTextRef.current = '';
    interimTextRef.current = '';
    lastCommittedSegmentRef.current = '';
    committedIndicesRef.current.clear();
    setError(null);
    setPreviewStatus(supported ? 'idle' : 'unsupported');
  }, [clearRestartTimeout, supported]);

  /* ---- Cleanup on unmount ---- */
  useEffect(() => {
    return () => {
      shouldContinueRef.current = false;
      clearRestartTimeout();
      if (noResultTimeoutRef.current) { clearTimeout(noResultTimeoutRef.current); noResultTimeoutRef.current = null; }
      releaseWakeLock();
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch {}
      }
    };
  }, [clearRestartTimeout]);

  return {
    supported,
    previewStatus,
    interimText,
    committedText,
    error,
    startPreview,
    stopPreview,
    pausePreview,
    resumePreview,
    resetPreview,
  };
}
