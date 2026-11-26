import { useCallback, useEffect, useRef, useState } from "react";

// Browser Web Speech API (Chrome/Edge). No backend, no API key.
const SpeechRecognitionCtor =
  typeof window !== "undefined" ? window.SpeechRecognition || window.webkitSpeechRecognition : undefined;

export const isSpeechRecognitionSupported = Boolean(SpeechRecognitionCtor);

const ERROR_MESSAGES = {
  "not-allowed": "Microphone permission denied. Allow mic access in the browser address bar and try again.",
  "service-not-allowed": "Speech recognition is blocked by the browser or system settings.",
  "audio-capture": "No microphone found. Connect one and try again.",
  "no-speech": "No speech detected. Click the mic and try again.",
  network: "Speech recognition needs an internet connection in this browser. Check your network.",
  "language-not-supported": "This language is not supported by your browser."
};

/**
 * Returns the raw transcript only. Interpretation (products, quantities) is a later stage.
 *  - transcript: committed final text (string)
 *  - interim:    live, not-yet-final text (string)
 *  - status:     "idle" | "listening" | "finalizing"
 */
export function useSpeechRecognition(lang = "en-IN") {
  const [status, setStatus] = useState("idle");
  const [transcript, setTranscript] = useState("");
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");

  const recognitionRef = useRef(null);
  const finalRef = useRef("");
  const interimRef = useRef("");

  const start = useCallback(() => {
    if (!SpeechRecognitionCtor) {
      setError("Voice recognition is not supported in this browser.");
      return;
    }
    setError("");
    setInterim("");
    interimRef.current = "";
    finalRef.current = "";
    setTranscript("");

    const recognition = new SpeechRecognitionCtor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = lang;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => setStatus("listening");

    recognition.onresult = (event) => {
      let interimText = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0].transcript;
        if (result.isFinal) {
          finalRef.current = (finalRef.current + " " + text).trim();
        } else {
          interimText += text;
        }
      }
      interimRef.current = interimText.trim();
      setTranscript(finalRef.current);
      setInterim(interimRef.current);
    };

    recognition.onerror = (event) => {
      if (event.error === "aborted") return; // caused by our own stop/abort
      setError(ERROR_MESSAGES[event.error] || `Speech recognition error: ${event.error}`);
    };

    recognition.onend = () => {
      // Promote any leftover interim text so a manual stop never loses words.
      if (interimRef.current) {
        finalRef.current = (finalRef.current + " " + interimRef.current).trim();
        setTranscript(finalRef.current);
        interimRef.current = "";
      }
      setInterim("");
      recognitionRef.current = null;
      setStatus("idle");
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch (e) {
      recognitionRef.current = null;
      setError("Could not start recognition: " + e.message);
    }
  }, [lang]);

  const stop = useCallback(() => {
    if (!recognitionRef.current) return;
    setStatus("finalizing");
    recognitionRef.current.stop(); // onend fires after the last result is delivered
  }, []);

  const reset = useCallback(() => {
    finalRef.current = "";
    setTranscript("");
    setInterim("");
    setError("");
  }, []);

  // Lets the UI/demo/manual input set a transcript without the microphone.
  const setManualTranscript = useCallback((text) => {
    finalRef.current = text;
    setTranscript(text);
    setInterim("");
    setError("");
  }, []);

  useEffect(() => () => recognitionRef.current?.abort(), []);

  return {
    supported: isSpeechRecognitionSupported,
    status,
    transcript,
    interim,
    error,
    start,
    stop,
    reset,
    setManualTranscript
  };
}
