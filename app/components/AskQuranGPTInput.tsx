'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { detectLanguage } from '../utils/languageDetection';

export interface AskQuranGPTInputProps {
  // content control (optional - if provided, component is controlled)
  value?: string;
  onChange?: (value: string) => void;

  // options control (optional - if provided, component is controlled)
  selectedContentTypes?: {
    tafsir: boolean;
    hadith: boolean;
    webSearch: boolean;
    suggestedQuestions: boolean;
  };
  onContentTypeChange?: (types: {
    tafsir: boolean;
    hadith: boolean;
    webSearch: boolean;
    suggestedQuestions: boolean;
  }) => void;

  onSend: (question: string, options: {
    tafsir: boolean;
    hadith: boolean;
    webSearch: boolean;
    suggestedQuestions: boolean;
    textSize: 'small' | 'medium' | 'large';
  }) => void;
  onReset?: () => void;
  /** When provided, a stop button replaces send while processing. */
  onStop?: () => void;
  isProcessing?: boolean; // To disable input during processing
  placeholder?: string;
}

export default function AskQuranGPTInput({
  value,
  onChange,
  selectedContentTypes: externalSelectedContentTypes,
  onContentTypeChange,
  onSend,
  onReset,
  onStop,
  isProcessing = false,
  placeholder = "Ask QuranGPT..."
}: AskQuranGPTInputProps) {
  // Internal state for uncontrolled mode
  const [internalValue, setInternalValue] = useState('');
  const [internalSelectedContentTypes, setInternalSelectedContentTypes] = useState({
    tafsir: true,
    hadith: false,
    webSearch: false,
    suggestedQuestions: false
  });

  // Derived state
  const inputValue = value !== undefined ? value : internalValue;
  const currentContentTypes = externalSelectedContentTypes !== undefined ? externalSelectedContentTypes : internalSelectedContentTypes;

  const [showContentTypeDropdown, setShowContentTypeDropdown] = useState(false);
  const [textSize, setTextSize] = useState<'small' | 'medium' | 'large'>('small');
  const [isImproving, setIsImproving] = useState(false);
  const [hasBeenImproved, setHasBeenImproved] = useState(false);
  const isImprovingRef = useRef(false);

  // Speech Recognition State
  const [isListening, setIsListening] = useState(false);
  const [isSpeechSupported, setIsSpeechSupported] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const accumulatedTextRef = useRef<string>('');

  // Check if speech recognition is supported
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const isSupported = !!(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function' && typeof MediaRecorder !== 'undefined');
      setIsSpeechSupported(isSupported);
    }
  }, []);

  // Cleanup speech recognition on unmount
  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch (e) {
          // Ignore
        }
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
        streamRef.current = null;
      }
      audioChunksRef.current = [];
      accumulatedTextRef.current = '';
    };
  }, []);

  // Reset hasBeenImproved when input value changes (user is typing new text)
  // Skip reset if we just improved the question
  useEffect(() => {
    if (!isImprovingRef.current) {
      setHasBeenImproved(false);
    }
    isImprovingRef.current = false;
  }, [inputValue]);

  // Click outside handler to close dropdown
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (showContentTypeDropdown) {
        const target = event.target as HTMLElement;
        if (!target.closest('.content-type-dropdown') && !target.closest('.plus-icon-button')) {
          setShowContentTypeDropdown(false);
        }
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showContentTypeDropdown]);

  // Handle value change
  const handleValueChange = (newValue: string) => {
    if (onChange) {
      onChange(newValue);
    } else {
      setInternalValue(newValue);
    }
  };

  // Handle send
  const handleSend = () => {
    if (!inputValue.trim()) {
      return;
    }
    onSend(inputValue.trim(), {
      ...currentContentTypes,
      textSize
    });
  };

  // Enter sends; Shift+Enter inserts a newline; ignore while composing (IME)
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleSend();
    }
  };

  // Handle content type toggle
  const handleContentTypeToggle = (contentType: 'tafsir' | 'hadith' | 'webSearch' | 'suggestedQuestions') => {
    const newTypes = {
      ...currentContentTypes,
      [contentType]: !currentContentTypes[contentType]
    };

    if (onContentTypeChange) {
      onContentTypeChange(newTypes);
    } else {
      setInternalSelectedContentTypes(newTypes);
    }
  };

  // Check if input has minimum words for improvement
  const hasMinimumWords = (text: string) => {
    const words = text.trim().split(/\s+/).filter(word => word.length > 0);
    return words.length >= 3;
  };

  // Handle improve question
  const handleImproveQuestion = async () => {
    if (!inputValue.trim() || isImproving || hasBeenImproved || !hasMinimumWords(inputValue)) return;

    setIsImproving(true);
    try {
      const language = detectLanguage(inputValue);
      const response = await fetch('/api/improve-question', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          question: inputValue.trim(),
          language: language
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `Failed to improve question (Status: ${response.status})`);
      }

      const data = await response.json();
      if (data.improvedQuestion) {
        isImprovingRef.current = true; // Mark that we're setting improved value
        handleValueChange(data.improvedQuestion);
        setHasBeenImproved(true);
      }
    } catch (error) {
      console.error('Error improving question:', error);
    } finally {
      setIsImproving(false);
    }
  };

  // Start speech recognition using ElevenLabs
  const startRecognition = useCallback(async () => {
    if (typeof window === 'undefined' || !navigator.mediaDevices || !MediaRecorder) {
      console.warn('MediaRecorder is not supported in this browser');
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mediaRecorder = new MediaRecorder(stream, {
        mimeType: MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4'
      });
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];
      accumulatedTextRef.current = '';

      const initialContent = inputValue.trim();

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        try {
          if (audioChunksRef.current.length > 0) {
            const completeAudioBlob = new Blob(audioChunksRef.current, { type: mediaRecorder.mimeType });

            if (completeAudioBlob.size > 1000) {
              const formData = new FormData();
              formData.append('file', completeAudioBlob, 'recording.webm');

              const response = await fetch('/api/speech-to-text', {
                method: 'POST',
                body: formData,
              });

              if (!response.ok) {
                const errorData = await response.json();
                console.error('ElevenLabs STT error:', errorData.error || 'Failed to transcribe audio');
                return;
              }

              const data = await response.json();
              const transcription = data.text || '';

              if (transcription.trim()) {
                const newContent = initialContent
                  ? `${initialContent} ${transcription}`.trim()
                  : transcription.trim();
                handleValueChange(newContent);
              }
            }
          }
        } catch (error) {
          console.error('Error processing transcription:', error);
        } finally {
          if (streamRef.current) {
            streamRef.current.getTracks().forEach(track => track.stop());
            streamRef.current = null;
          }
          audioChunksRef.current = [];
          accumulatedTextRef.current = '';
        }
      };

      mediaRecorder.start();
      setIsListening(true);
      return true;
    } catch (error: any) {
      console.error('Error starting recording:', error);
      setIsListening(false);
      return false;
    }
  }, [inputValue, onChange, internalValue]); // handleValueChange dependency is implicit

  // Handle speech recognition
  const handleSpeechRecognition = useCallback(() => {
    if (isListening) {
      // Stop recording
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
          setIsListening(false);
        } catch (e) {
          console.error('Error stopping recording:', e);
          setIsListening(false);
        }
      } else {
        setIsListening(false);
      }
      return;
    }

    // Start recognition
    startRecognition();
  }, [isListening, startRecognition]);

  const contentTypeOptions: Array<{ id: keyof typeof currentContentTypes; label: string; description: string }> = [
    { id: 'tafsir', label: 'Tafsir', description: 'Classical commentary on each ayah' },
    { id: 'hadith', label: 'Hadith', description: 'Related prophetic narrations' },
    { id: 'webSearch', label: 'Web search', description: 'Scholarly articles from the web' },
    { id: 'suggestedQuestions', label: 'Follow-ups', description: 'Suggested next questions' },
  ];

  const hasText = inputValue.trim().length > 0;
  const iconButton = 'flex items-center justify-center w-8 h-8 rounded-lg transition-colors focus-ring';

  return (
    <div className="relative w-full">
      {/* Tools menu */}
      <AnimatePresence>
        {showContentTypeDropdown && (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{ duration: 0.12, ease: 'easeOut' }}
            role="menu"
            className="content-type-dropdown absolute z-[60] bottom-[calc(100%+8px)] left-0 w-72 max-w-[calc(100vw-2rem)] p-1.5 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-lg shadow-gray-900/5 dark:shadow-black/40"
          >
            <div className="px-2.5 pt-1.5 pb-2 text-xs font-medium text-gray-500 dark:text-gray-400">Include in answer</div>
            {contentTypeOptions.map((type) => {
              const isActive = currentContentTypes[type.id];
              return (
                <button
                  key={type.id}
                  role="menuitemcheckbox"
                  aria-checked={isActive}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleContentTypeToggle(type.id);
                  }}
                  className="w-full px-2.5 py-2 flex items-center justify-between gap-3 rounded-lg text-left transition-colors hover:bg-gray-50 dark:hover:bg-gray-800/60"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-gray-900 dark:text-gray-100">{type.label}</span>
                    <span className="block text-xs text-gray-500 dark:text-gray-400 truncate">{type.description}</span>
                  </span>
                  <span className={`flex-shrink-0 w-8 h-[18px] rounded-full p-0.5 transition-colors ${isActive ? 'bg-amber-500' : 'bg-gray-200 dark:bg-gray-700'}`}>
                    <span className={`block w-3.5 h-3.5 rounded-full bg-white shadow-sm transition-transform ${isActive ? 'translate-x-[14px]' : 'translate-x-0'}`} />
                  </span>
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Voice input status */}
      <AnimatePresence>
        {isListening && (
          <motion.div
            key="voice-wave"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="mb-2 flex items-center justify-center gap-3 py-2">
              <div className="flex items-center gap-1 h-5" aria-hidden="true">
                {[...Array(5)].map((_, i) => (
                  <motion.span
                    key={i}
                    className="w-1 bg-amber-500 rounded-full"
                    animate={{ height: [4, 18, 4] }}
                    transition={{ duration: 0.8, repeat: Infinity, delay: i * 0.1, ease: 'easeInOut' }}
                  />
                ))}
              </div>
              <span className="text-sm text-gray-600 dark:text-gray-300">Listening… tap stop when done</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Composer */}
      <div
        className={`relative rounded-2xl border bg-white dark:bg-gray-900 shadow-sm transition-[border-color,box-shadow] duration-150 border-gray-200 dark:border-gray-800 focus-within:border-amber-400/70 dark:focus-within:border-amber-500/40 focus-within:shadow-[0_0_0_4px_rgba(245,158,11,0.08)] ${isProcessing ? 'opacity-90' : ''}`}
      >
        <label htmlFor="ask-quran-input" className="sr-only">Ask a question</label>
        <textarea
          id="ask-quran-input"
          value={inputValue}
          onChange={(e) => handleValueChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          rows={2}
          disabled={isProcessing}
          className="block w-full bg-transparent text-gray-900 dark:text-gray-100 border-none resize-none focus:outline-none text-base leading-relaxed placeholder:text-gray-400 dark:placeholder:text-gray-500 pt-3.5 px-4 pb-1 overflow-y-auto scrollbar-hide disabled:cursor-not-allowed"
          style={{ minHeight: '60px', maxHeight: '160px' }}
        />

        <div className="flex items-center justify-between gap-2 px-2 pb-2">
          {/* Left: tools */}
          <div className="flex items-center gap-1.5 min-w-0 overflow-hidden">
            <button
              onClick={() => setShowContentTypeDropdown(!showContentTypeDropdown)}
              disabled={isProcessing}
              className={`plus-icon-button ${iconButton} ${showContentTypeDropdown
                ? 'bg-gray-100 text-gray-900 dark:bg-gray-800 dark:text-white'
                : 'text-gray-500 hover:text-gray-900 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-white dark:hover:bg-gray-800'
                }`}
              title="Answer options"
              aria-label="Answer options"
              aria-haspopup="menu"
              aria-expanded={showContentTypeDropdown}
            >
              <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 6h10M4 12h6M4 18h10M17 4v4M14 6h6M13 10v4M10 12h6M17 16v4M14 18h6" />
              </svg>
            </button>

            <AnimatePresence mode="popLayout" initial={false}>
              {contentTypeOptions.filter((t) => currentContentTypes[t.id]).map((type) => (
                <motion.button
                  key={type.id}
                  layout
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  onClick={() => handleContentTypeToggle(type.id)}
                  disabled={isProcessing}
                  title={`Remove ${type.label}`}
                  className="group/pill inline-flex items-center gap-1 h-7 pl-2.5 pr-2 rounded-full text-xs font-medium whitespace-nowrap bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-500/20 transition-colors"
                >
                  {type.label}
                  <svg className="w-3 h-3 opacity-50 group-hover/pill:opacity-100" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" /></svg>
                </motion.button>
              ))}
            </AnimatePresence>
          </div>

          {/* Right: actions */}
          <div className="flex items-center gap-1 flex-shrink-0">
            {hasText && hasMinimumWords(inputValue) && !hasBeenImproved && !isProcessing && (
              <button
                onClick={handleImproveQuestion}
                disabled={isImproving}
                className={`${iconButton} text-gray-500 hover:text-amber-600 hover:bg-amber-50 dark:text-gray-400 dark:hover:text-amber-400 dark:hover:bg-amber-500/10`}
                title="Improve question"
                aria-label="Improve question"
              >
                {isImproving ? (
                  <span className="w-4 h-4 rounded-full border-2 border-gray-300 dark:border-gray-600 border-t-amber-500 animate-spin" />
                ) : (
                  <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456z" /></svg>
                )}
              </button>
            )}

            {onReset && hasText && !isProcessing && (
              <button
                onClick={onReset}
                className={`${iconButton} text-gray-500 hover:text-gray-900 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-white dark:hover:bg-gray-800`}
                title="Clear"
                aria-label="Clear"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            )}

            {isSpeechSupported && !hasText && !isProcessing && (
              <button
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleSpeechRecognition();
                }}
                className={`${iconButton} ${isListening
                  ? 'bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-400'
                  : 'text-gray-500 hover:text-gray-900 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-white dark:hover:bg-gray-800'
                  }`}
                title={isListening ? 'Stop recording' : 'Voice input'}
                aria-label={isListening ? 'Stop recording' : 'Voice input'}
                type="button"
              >
                {isListening ? (
                  <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>
                ) : (
                  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" /></svg>
                )}
              </button>
            )}

            {isProcessing && onStop ? (
              <button
                onClick={onStop}
                className={`${iconButton} bg-gray-900 text-white hover:bg-gray-700 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-200`}
                title="Stop generating"
                aria-label="Stop generating"
              >
                <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="14" rx="2" /></svg>
              </button>
            ) : (
              <button
                onClick={handleSend}
                disabled={!hasText || isProcessing}
                className={`${iconButton} ${hasText && !isProcessing
                  ? 'bg-amber-500 text-white hover:bg-amber-600 shadow-sm'
                  : 'bg-gray-100 text-gray-400 dark:bg-gray-800 dark:text-gray-500 cursor-not-allowed'
                  }`}
                title="Send"
                aria-label="Send question"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M12 19V5m0 0l-6 6m6-6l6 6" /></svg>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
