'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { useEffect, useState, useMemo } from 'react';

export type ProgressStep =
  | 'understanding'
  | 'fetching_ayahs'
  | 'fetching_translations'
  | 'fetching_recitation'
  | 'fetching_tafsir'
  | 'web_search_ayahs'
  | 'writing_explanation'
  | 'fetching_hadith'
  | 'web_search_hadith'
  | 'writing_hadith_explanation'
  | 'generating_questions';

interface ProgressIndicatorProps {
  currentStep: ProgressStep | null;
  selectedContentTypes: {
    tafsir: boolean;
    hadith: boolean;
    webSearch: boolean;
    suggestedQuestions: boolean;
  };
  question: string;
  textSize?: 'small' | 'medium' | 'large';
}

const getSteps = (contentTypes: {
  tafsir: boolean;
  hadith: boolean;
  webSearch: boolean;
  suggestedQuestions: boolean;
}): Array<{ key: ProgressStep; label: string }> => {
  const steps: Array<{ key: ProgressStep; label: string }> = [
    { key: 'understanding', label: 'Understanding your question' },
    { key: 'fetching_ayahs', label: 'Finding relevant ayahs' },
    { key: 'fetching_translations', label: 'Fetching Arabic text and translations' },
    { key: 'fetching_recitation', label: 'Preparing recitations' },
  ];

  if (contentTypes.tafsir) {
    steps.push({
      key: 'fetching_tafsir',
      label: 'Reading tafsir (Ibn Kathir, Maarif-ul-Quran, Tazkirul Quran)'
    });
  }

  if (contentTypes.webSearch) {
    steps.push({
      key: 'web_search_ayahs',
      label: 'Searching the web for related articles'
    });
  }

  steps.push({
    key: 'writing_explanation',
    label: contentTypes.webSearch
      ? 'Writing explanations, drawing on articles found'
      : 'Writing explanations for each ayah'
  });

  if (contentTypes.hadith) {
    steps.push({
      key: 'fetching_hadith',
      label: 'Finding relevant hadith'
    });

    if (contentTypes.webSearch) {
      steps.push({
        key: 'web_search_hadith',
        label: 'Searching the web for hadith commentary'
      });
    }

    steps.push({
      key: 'writing_hadith_explanation',
      label: contentTypes.webSearch
        ? 'Explaining each hadith in context, with sources'
        : 'Explaining each hadith in context'
    });
  }

  if (contentTypes.suggestedQuestions) {
    steps.push({
      key: 'generating_questions',
      label: 'Suggesting follow-up questions'
    });
  }

  return steps;
};

export default function ProgressIndicator({
  currentStep,
  selectedContentTypes,
  question,
  textSize = 'small'
}: ProgressIndicatorProps) {
  // Memoize steps to prevent recreation on every render
  const steps = useMemo(() => getSteps(selectedContentTypes), [
    selectedContentTypes.tafsir,
    selectedContentTypes.hadith,
    selectedContentTypes.webSearch,
    selectedContentTypes.suggestedQuestions
  ]);

  const [completedSteps, setCompletedSteps] = useState<Set<ProgressStep>>(new Set());
  const [isExpanded, setIsExpanded] = useState(false);
  const [currentStepIndex, setCurrentStepIndex] = useState<number>(-1);
  const [duaIndex, setDuaIndex] = useState(0);

  // Rotate dua every 4 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      setDuaIndex(prev => (prev + 1) % 5);
    }, 4000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (currentStep) {
      const index = steps.findIndex(s => s.key === currentStep);
      if (index !== -1) {
        setCurrentStepIndex(prevIndex => {
          // Only update if the index actually changed
          if (prevIndex !== index) {
            return index;
          }
          return prevIndex;
        });
        // Mark previous steps as completed
        setCompletedSteps(prev => {
          const newSet = new Set(prev);
          for (let i = 0; i < index; i++) {
            newSet.add(steps[i].key);
          }
          return newSet;
        });
      }
    } else {
      // Reset when currentStep is null
      setCurrentStepIndex(-1);
      setCompletedSteps(new Set());
    }
  }, [currentStep, steps]);

  const getStepStatus = (stepKey: ProgressStep, index: number) => {
    if (completedSteps.has(stepKey)) {
      return 'completed';
    }
    if (currentStepIndex === index) {
      return 'active';
    }
    if (currentStepIndex > index) {
      return 'completed';
    }
    return 'pending';
  };


  const doneCount = Math.max(0, Math.min(currentStepIndex, steps.length));
  const progress = steps.length ? Math.round(((doneCount + (currentStepIndex >= 0 ? 0.5 : 0)) / steps.length) * 100) : 0;
  const bodyTextClass = textSize === 'large' ? 'text-xl' : textSize === 'medium' ? 'text-lg' : 'text-base';

  return (
    <div className="w-full space-y-5">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: 'easeOut' }}
        className="question-card"
      >
        <div className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1.5">Your question</div>
        <div className={`text-gray-900 dark:text-gray-100 leading-relaxed font-medium ${bodyTextClass}`}>{question}</div>
      </motion.div>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.3, delay: 0.05 }}
        className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900/60 shadow-sm overflow-hidden"
      >
        {/* Thin progress bar */}
        <div className="h-0.5 bg-gray-100 dark:bg-gray-800">
          <motion.div
            className="h-full bg-amber-500"
            initial={{ width: 0 }}
            animate={{ width: `${progress}%` }}
            transition={{ duration: 0.5, ease: 'easeOut' }}
          />
        </div>

        <div className="px-5 py-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-gray-100">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-60" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500" />
              </span>
              Working on your answer
              {currentStepIndex >= 0 && (
                <span className="text-gray-400 dark:text-gray-500 font-normal tabular-nums">
                  {Math.min(currentStepIndex + 1, steps.length)}/{steps.length}
                </span>
              )}
            </div>
            <button
              onClick={() => setIsExpanded(!isExpanded)}
              className="text-xs text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white transition-colors flex items-center gap-1 rounded focus-ring"
              aria-expanded={isExpanded}
            >
              {isExpanded ? 'Hide steps' : 'Show steps'}
              <svg className={`w-3.5 h-3.5 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>
          </div>

          <div className={`mt-3 ${isExpanded ? 'space-y-1' : 'h-8 overflow-hidden'}`}>
            <AnimatePresence mode="popLayout" initial={false}>
              {steps.map((step, index) => {
                const shouldShow = isExpanded
                  ? true
                  : index === (currentStepIndex === -1 ? 0 : currentStepIndex);
                if (!shouldShow) return null;

                const status = getStepStatus(step.key, index);
                const isActive = status === 'active';
                const isCompleted = status === 'completed';

                return (
                  <motion.div
                    key={step.key}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18 }}
                    className="flex items-center gap-3 h-8"
                  >
                    <span className="flex-shrink-0 w-5 h-5 flex items-center justify-center">
                      {isCompleted ? (
                        <span className="w-5 h-5 rounded-full bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" /></svg>
                        </span>
                      ) : isActive ? (
                        <span className="w-4 h-4 rounded-full border-2 border-gray-200 dark:border-gray-700 border-t-amber-500 animate-spin" />
                      ) : (
                        <span className="w-1.5 h-1.5 rounded-full bg-gray-300 dark:bg-gray-700" />
                      )}
                    </span>
                    <p className={`text-sm truncate ${isActive
                      ? 'text-gray-900 dark:text-gray-100'
                      : isCompleted
                        ? 'text-gray-500 dark:text-gray-400'
                        : 'text-gray-400 dark:text-gray-600'
                      }`}>
                      {step.label}
                    </p>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        </div>
      </motion.div>

      {/* Rotating verse while waiting */}
      <div className="h-6 flex items-center justify-center">
        <AnimatePresence mode="wait">
          <motion.p
            key={duaIndex}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4 }}
            className="text-xs text-gray-500 dark:text-gray-400 italic text-center"
          >
            {[
              '“And your Lord says, Call upon Me; I will respond to you.” — Quran 40:60',
              '“Indeed, with hardship comes ease.” — Quran 94:6',
              '“So remember Me; I will remember you.” — Quran 2:152',
              '“My Lord, increase me in knowledge.” — Quran 20:114',
              '“He is with you wherever you are.” — Quran 57:4',
            ][duaIndex]}
          </motion.p>
        </AnimatePresence>
      </div>
    </div>
  );
}
