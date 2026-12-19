"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type VoiceAction = "next" | "verify" | "defect" | "repeat" | "back" | "help";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

interface UseVoiceCommandsOptions {
  onCommand: (action: VoiceAction, rawTranscript: string) => void;
  autoStart?: boolean;
}

function parseVoiceTrigger(transcript: string): VoiceAction | null {
  const normalized = transcript.toLowerCase().trim();
  if (/\b(next|done|ho gaya|hogaya|aage)\b/.test(normalized)) return "next";
  if (/\b(verify|check)\b/.test(normalized)) return "verify";
  if (/\b(defect|issue|kharaab|kharab|galat)\b/.test(normalized)) return "defect";
  if (/\b(repeat)\b/.test(normalized)) return "repeat";
  if (/\b(back|undo)\b/.test(normalized)) return "back";
  if (/\b(help|solve|madad)\b/.test(normalized)) return "help";
  return null;
}

export function useVoiceCommands({
  onCommand,
  autoStart = false,
}: UseVoiceCommandsOptions) {
  const [isListening, setIsListening] = useState(false);
  const [isSupported, setIsSupported] = useState(false);
  const [lastTranscript, setLastTranscript] = useState("");

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const wantListeningRef = useRef(false);
  const onCommandRef = useRef(onCommand);
  const lastTriggerTimeRef = useRef(0);

  useEffect(() => {
    onCommandRef.current = onCommand;
  }, [onCommand]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      return;
    }

    const recognition = new SpeechRec();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-IN";

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      let latest = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        latest += event.results[i][0]?.transcript ?? "";
      }
      const cleaned = latest.trim();
      if (!cleaned) return;
      setLastTranscript(cleaned);

      const action = parseVoiceTrigger(cleaned);
      if (action) {
        const now = Date.now();
        // Debounce duplicate triggers from interim+final results
        if (now - lastTriggerTimeRef.current > 1200) {
          lastTriggerTimeRef.current = now;
          onCommandRef.current(action, cleaned);
        }
      }
    };

    recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        wantListeningRef.current = false;
        setIsListening(false);
      }
    };

    recognition.onend = () => {
      if (wantListeningRef.current) {
        try {
          recognition.start();
        } catch {
          setIsListening(false);
          wantListeningRef.current = false;
        }
      } else {
        setIsListening(false);
      }
    };

    recognitionRef.current = recognition;

    const timer = window.setTimeout(() => {
      setIsSupported(true);
      if (autoStart) {
        wantListeningRef.current = true;
        try {
          recognition.start();
          setIsListening(true);
        } catch {
          wantListeningRef.current = false;
          setIsListening(false);
        }
      }
    }, 0);

    return () => {
      window.clearTimeout(timer);
      wantListeningRef.current = false;
      try {
        recognition.stop();
      } catch {
        // ignore cleanup error
      }
      recognitionRef.current = null;
    };
  }, [autoStart]);

  const toggleListening = useCallback(() => {
    const recognition = recognitionRef.current;
    if (!recognition) return;

    if (wantListeningRef.current) {
      wantListeningRef.current = false;
      setIsListening(false);
      try {
        recognition.stop();
      } catch {
        // ignore
      }
    } else {
      wantListeningRef.current = true;
      setIsListening(true);
      try {
        recognition.start();
      } catch {
        // Already started or blocked
      }
    }
  }, []);

  return {
    isListening,
    lastTranscript,
    isSupported,
    toggleListening,
  };
}
