import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

interface SpeechRecognitionInstance extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: ((event: Event) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: ((event: Event) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

interface WindowWithSpeechRecognition {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

export interface UseSpeechTranscriptionOptions {
  initialTranscript?: string;
  lang?: string;
}

export interface UseSpeechTranscriptionResult {
  isSupported: boolean;
  isListening: boolean;
  transcript: string;
  interimTranscript: string;
  error: string | null;
  start: () => boolean;
  stop: () => void;
  reset: (nextTranscript?: string) => void;
  setTranscript: Dispatch<SetStateAction<string>>;
}

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as unknown as WindowWithSpeechRecognition;
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function appendTranscriptSegment(existing: string, segment: string): string {
  const trimmedSegment = segment.trim();
  if (!trimmedSegment) {
    return existing;
  }
  if (!existing.trim()) {
    return trimmedSegment;
  }
  const needsSpace = !/[\s\n]$/.test(existing);
  return needsSpace ? `${existing} ${trimmedSegment}` : `${existing}${trimmedSegment}`;
}

function formatSpeechError(errorCode: string): string {
  switch (errorCode) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Speech recognition permission denied.';
    case 'network':
      return 'Live speech transcription needs a network connection on this device.';
    case 'no-speech':
      return 'No speech detected yet.';
    case 'audio-capture':
      return 'Microphone is unavailable for speech transcription.';
    default:
      return `Speech transcription unavailable (${errorCode}).`;
  }
}

const FATAL_SPEECH_ERRORS = new Set([
  'not-allowed',
  'service-not-allowed',
  'audio-capture',
  'network',
]);

export function useSpeechTranscription(
  options: UseSpeechTranscriptionOptions = {}
): UseSpeechTranscriptionResult {
  const { initialTranscript = '', lang } = options;

  const isSupported = getSpeechRecognitionConstructor() !== null;
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState(initialTranscript);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const shouldListenRef = useRef(false);
  const isMountedRef = useRef(true);
  const restartTimeoutRef = useRef<number | null>(null);
  const interimTranscriptRef = useRef('');

  const updateInterimTranscript = useCallback((next: string) => {
    interimTranscriptRef.current = next;
    setInterimTranscript(next);
  }, []);

  const clearRestartTimer = useCallback(() => {
    if (restartTimeoutRef.current !== null) {
      window.clearTimeout(restartTimeoutRef.current);
      restartTimeoutRef.current = null;
    }
  }, []);

  const teardownInstance = useCallback(
    (abort: boolean) => {
      clearRestartTimer();
      const instance = recognitionRef.current;
      if (!instance) {
        return;
      }
      instance.onstart = null;
      instance.onresult = null;
      instance.onerror = null;
      instance.onend = null;
      recognitionRef.current = null;
      try {
        if (abort) {
          instance.abort();
        } else {
          instance.stop();
        }
      } catch {
        // Ignore already-stopped recognition errors across browser implementations.
      }
    },
    [clearRestartTimer]
  );

  const startSession = useCallback((): boolean => {
    const SpeechRecognitionCtor = getSpeechRecognitionConstructor();
    if (!SpeechRecognitionCtor) {
      if (isMountedRef.current) {
        setIsListening(false);
      }
      return false;
    }

    teardownInstance(true);

    try {
      const recognition = new SpeechRecognitionCtor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang =
        lang ??
        (typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'en-US');

      recognition.onstart = () => {
        if (!isMountedRef.current) return;
        setIsListening(true);
        setError(null);
      };

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        if (!isMountedRef.current) return;

        let finalChunk = '';
        let interimChunk = '';

        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const text = result?.[0]?.transcript ?? '';
          if (!text) continue;
          if (result.isFinal) {
            finalChunk = appendTranscriptSegment(finalChunk, text);
          } else {
            interimChunk = appendTranscriptSegment(interimChunk, text);
          }
        }

        if (finalChunk) {
          setTranscript((prev) => appendTranscriptSegment(prev, finalChunk));
        }
        updateInterimTranscript(interimChunk);
      };

      recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
        if (!isMountedRef.current) return;
        if (event.error === 'aborted') {
          return;
        }
        if (FATAL_SPEECH_ERRORS.has(event.error)) {
          shouldListenRef.current = false;
          setIsListening(false);
          updateInterimTranscript('');
        }
        if (event.error !== 'no-speech') {
          setError(formatSpeechError(event.error));
        }
      };

      recognition.onend = () => {
        if (!isMountedRef.current) return;
        recognitionRef.current = null;
        updateInterimTranscript('');

        if (shouldListenRef.current) {
          // Some engines (e.g. mobile Safari / Chrome) end continuous sessions after pauses.
          clearRestartTimer();
          restartTimeoutRef.current = window.setTimeout(() => {
            if (isMountedRef.current && shouldListenRef.current) {
              startSession();
            }
          }, 180);
          return;
        }

        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
      return true;
    } catch {
      recognitionRef.current = null;
      shouldListenRef.current = false;
      if (isMountedRef.current) {
        setIsListening(false);
        setError('Could not start live speech transcription.');
      }
      return false;
    }
  }, [clearRestartTimer, lang, teardownInstance]);

  const start = useCallback((): boolean => {
    if (!getSpeechRecognitionConstructor()) {
      setIsListening(false);
      return false;
    }
    setError(null);
    shouldListenRef.current = true;
    return startSession();
  }, [startSession]);

  const stop = useCallback(() => {
    shouldListenRef.current = false;
    clearRestartTimer();
    const instance = recognitionRef.current;
    if (instance) {
      try {
        instance.stop();
      } catch {
        teardownInstance(true);
      }
    }
    const pendingInterim = interimTranscriptRef.current;
    updateInterimTranscript('');
    if (pendingInterim.trim()) {
      setTranscript((prev) => appendTranscriptSegment(prev, pendingInterim));
    }
    setIsListening(false);
  }, [clearRestartTimer, teardownInstance, updateInterimTranscript]);

  const reset = useCallback(
    (nextTranscript = '') => {
      shouldListenRef.current = false;
      teardownInstance(true);
      setTranscript(nextTranscript);
      updateInterimTranscript('');
      setError(null);
      setIsListening(false);
    },
    [teardownInstance, updateInterimTranscript]
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      shouldListenRef.current = false;
      teardownInstance(true);
    };
  }, [teardownInstance]);

  return {
    isSupported,
    isListening,
    transcript,
    interimTranscript,
    error,
    start,
    stop,
    reset,
    setTranscript,
  };
}
