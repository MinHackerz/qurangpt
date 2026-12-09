'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useHadithManager } from '../hooks/useHadithManager';

import AskQuranGPTInput from './AskQuranGPTInput';

interface ChatSectionProps {
  content: string;
  setContent: (content: string) => void;
  askQuran: () => void;
  resetForm: () => void;
  isProcessing: boolean;
  error: string;
  showSummary: boolean;
  // Hero section props
  getGreetingMessage?: () => React.ReactNode;
  // Content type selection props
  selectedContentTypes?: {
    tafsir: boolean;
    hadith: boolean;
    webSearch: boolean;
    suggestedQuestions: boolean;
  };
  onContentTypeChange?: (contentTypes: {
    tafsir: boolean;
    hadith: boolean;
    webSearch: boolean;
    suggestedQuestions: boolean;
  }) => void;
  // Stop operation functionality
  onStopOperation?: () => void;
}



export default function ChatSection({
  content,
  setContent,
  askQuran,
  resetForm,
  isProcessing,
  error,
  showSummary,
  // Hero section props
  getGreetingMessage,
  // Content type selection props
  selectedContentTypes = { tafsir: true, hadith: false, webSearch: false, suggestedQuestions: false },
  onContentTypeChange,
  // Stop operation functionality
  onStopOperation
}: ChatSectionProps) {
  const [sidebarOffset, setSidebarOffset] = useState<number>(0);
  const [isMobile, setIsMobile] = useState<boolean>(false);
  // Hadith management
  useHadithManager();

  // Determine current state
  const isDefaultState = !showSummary && !isProcessing; // Show hero section

  // Detect mobile and track sidebar offset for consistent desktop alignment with VerticalActionBar
  useEffect(() => {
    const checkMobile = () => {
      const mobile = typeof window !== 'undefined' && window.innerWidth < 640;
      setIsMobile(mobile);
      if (mobile) {
        setSidebarOffset(0);
      }
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  useEffect(() => {
    const onSidebar = (e: any) => {
      if (e?.detail?.width !== undefined) {
        if (!isMobile) {
          setSidebarOffset(e.detail.width);
        } else {
          setSidebarOffset(0);
        }
      }
    };
    window.addEventListener('qgpt:sidebar', onSidebar as EventListener);

    // Request initial sidebar width on mount
    const requestInitialWidth = () => {
      const event = new CustomEvent('qgpt:request-sidebar-width');
      window.dispatchEvent(event);
    };

    // Request initial width after a short delay to ensure VerticalActionBar is mounted
    const timeoutId = setTimeout(requestInitialWidth, 100);

    return () => {
      window.removeEventListener('qgpt:sidebar', onSidebar as EventListener);
      clearTimeout(timeoutId);
    };
  }, [isMobile]);


  const handleSend = () => askQuran();

  // Lock body scrolling when landing page is visible
  useEffect(() => {
    if (isDefaultState) {
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
    } else {
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
    }
    return () => {
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
    };
  }, [isDefaultState]);

  return (
    <>
      {/* Hero - default state only */}
      {isDefaultState && (
        <header className="relative z-10 h-[calc(100dvh-200px)] sm:h-[calc(100dvh-170px)] flex flex-col justify-center overflow-hidden pt-14 sm:pt-0">
          <div className="max-w-4xl mx-auto px-6 w-full">
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: 'easeOut' }}
              className="text-center"
            >
              {(() => {
                const greeting = getGreetingMessage?.();
                return greeting ? <div className="mb-5">{greeting}</div> : null;
              })()}

              <h1 className="text-4xl sm:text-5xl font-serif tracking-tight text-gray-900 dark:text-white">
                QuranGPT
              </h1>
              <p className="mt-3 text-base sm:text-lg text-gray-500 dark:text-gray-400 max-w-xl mx-auto">
                Ask a question and get answers grounded in the Quran, with tafsir and hadith.
              </p>

              <div className="mt-6 flex items-center justify-center gap-3" aria-hidden="true">
                <div className="h-px w-12 bg-gradient-to-r from-transparent to-gray-300 dark:to-gray-700" />
                <span className="text-amber-500/70 dark:text-amber-400/60 text-sm">۞</span>
                <div className="h-px w-12 bg-gradient-to-l from-transparent to-gray-300 dark:to-gray-700" />
              </div>
            </motion.div>
          </div>
        </header>
      )}

      {/* Input - fixed to the bottom of the viewport */}
      <div
        className="fixed bottom-0 left-0 right-0 z-50 transition-[padding] duration-300"
        style={{ paddingLeft: !isMobile ? sidebarOffset : 0 }}
      >
        <div className="relative w-full px-3 sm:px-8 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {/* Solid backdrop with a soft fade into the content above */}
          <div className="absolute inset-0 bg-gray-50 dark:bg-gray-950 pointer-events-none" />
          <div className="absolute inset-x-0 -top-8 h-8 bg-gradient-to-t from-gray-50 dark:from-gray-950 to-transparent pointer-events-none" />

          <div className="relative w-full max-w-3xl mx-auto">
            <AnimatePresence>
              {error && !isProcessing && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  transition={{ duration: 0.2 }}
                  role="alert"
                  className="mb-2 flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300"
                >
                  <svg className="w-4 h-4 mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /></svg>
                  <span>{error}</span>
                </motion.div>
              )}
            </AnimatePresence>

            <AskQuranGPTInput
              value={content}
              onChange={setContent}
              selectedContentTypes={selectedContentTypes}
              onContentTypeChange={onContentTypeChange}
              onSend={handleSend}
              onReset={showSummary || content.trim() ? resetForm : undefined}
              onStop={onStopOperation}
              isProcessing={isProcessing}
            />

            <div className="mt-2.5 flex flex-col sm:flex-row items-center justify-center gap-x-3 gap-y-1 text-[11px] sm:text-xs text-gray-400 dark:text-gray-500">
              <p className="text-center">AI-generated answers may contain errors. Verify with qualified scholars.</p>
              <span className="hidden sm:inline text-gray-300 dark:text-gray-700" aria-hidden="true">·</span>
              <div className="flex items-center gap-3">
                <Link href="/transparency" className="hover:text-gray-700 dark:hover:text-gray-300 transition-colors">
                  Transparency
                </Link>
                <span className="text-gray-300 dark:text-gray-700" aria-hidden="true">·</span>
                <a
                  href="https://menajul.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group inline-flex items-center gap-1 text-gray-400 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 transition-colors"
                >
                  Crafted by
                  <span className="font-semibold tracking-tight bg-gradient-to-r from-amber-500 to-amber-700 dark:from-amber-300 dark:to-amber-500 bg-clip-text text-transparent">
                    Menajul
                  </span>
                  <svg className="w-3 h-3 text-amber-600 dark:text-amber-400 opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M7 17L17 7M9 7h8v8" />
                  </svg>
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
