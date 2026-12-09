'use client';

import { useCallback, useState, useEffect, Suspense, useRef } from 'react';
import { motion } from 'framer-motion';
import Script from 'next/script';
import { useSearchParams } from 'next/navigation';
import { processContentLinks } from './utils/contentUtils';
import {
  ChatSection,
  MinimalHeader,
  SourcesSection,
  VerticalActionBar,
  ReadQuran,
} from './components';
import ShareModal from './components/ShareModal';
import ServiceWorkerRegistration from './components/ServiceWorkerRegistration';
import DynamicThemeColor from './components/DynamicThemeColor';
import ProgressIndicator from './components/ProgressIndicator';


import { useChatManager } from './hooks/useChatManager';
import { useAIResponse } from './hooks/useAIResponse';
import { useGlobalEventDelegation } from './hooks/useGlobalEventDelegation';
import { getGlobalAbortManager } from './hooks/useAbortManager';
import { useTranslationManager } from './hooks/useTranslationManager';


// Extend Window interface for tafsir functionality
declare global {
  interface Window {
    setupTafsirEventDelegation?: () => void;
    toggleTafsir?: (tafsirId: string) => void;
  }
}

function HomeContent() {
  // Use custom hooks for better organization
  const chatManager = useChatManager();
  const searchParams = useSearchParams();
  const hasProcessedUrlQuestion = useRef(false);
  const { copyAIContentOnly } = useTranslationManager();

  // Initialize global event delegation for suggested questions and other interactive elements
  useGlobalEventDelegation();

  // Sidebar offset state
  const [sidebarOffset, setSidebarOffset] = useState<number>(0);
  const [isMobile, setIsMobile] = useState<boolean>(false);

  const [activeComponent, setActiveComponent] = useState<string | null>(null);

  // Define the component switching handler outside useEffect
  const onShowComponent = useCallback((e: any) => {
    const component = e?.detail?.component as string;
    if (component) {
      // First, hide all other components and views
      setActiveComponent(null);

      // Reset chat state completely to prevent chat outputs from appearing in new tabs
      chatManager.resetForm();

      // Then show only the requested component
      if (component === 'read-quran') {
        setActiveComponent(component);
      }
    }
  }, [chatManager]);

  // Detect mobile devices and handle resize
  useEffect(() => {
    const checkMobile = () => {
      const mobile = typeof window !== 'undefined' && window.innerWidth < 640;
      setIsMobile(mobile);
      if (mobile) {
        setSidebarOffset(0);
      } else {
        // Re-sync with the sidebar when moving from mobile to desktop widths
        window.dispatchEvent(new CustomEvent('qgpt:request-sidebar-width'));
      }
    };

    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  useEffect(() => {
    const onSidebar = (e: any) => {
      if (e?.detail?.width !== undefined) {
        // Only apply sidebar offset on desktop (sm and above)
        if (!isMobile) {
          setSidebarOffset(e.detail.width);
        } else {
          setSidebarOffset(0);
        }
      }
    };
    const onOpenChat = () => {
      // Hide all components and views first
      setActiveComponent(null);

      // Toggle chat state - if chat is already active, close it; if not, open it
      if (chatManager.isChatActive) {
        // Chat is active, so close it and reset to default state
        chatManager.setIsChatActive(false);
        chatManager.setShowSummary(false);
        chatManager.setContent('');
        chatManager.setSubmittedQuestion('');
        chatManager.setSummary('');
        chatManager.setDisplayedContent('');
        chatManager.setError('');
        chatManager.setIsProcessing(false);
        // Ensure proper alignment by re-dispatching sidebar event with current offset
        setTimeout(() => {
          // Re-dispatch sidebar event to restore proper alignment
          const sidebarEvent = new CustomEvent('qgpt:sidebar', { detail: { width: sidebarOffset } });
          window.dispatchEvent(sidebarEvent);
          // Focus the input in the hero section and scroll to top
          const evt = new CustomEvent('qgpt:focus-chat-input');
          window.dispatchEvent(evt);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }, 100); // Slightly longer delay to ensure state is fully reset
      } else {
        // Chat is not active, so open it
        chatManager.setIsChatActive(true);
        // Focus the input in the chat section
        setTimeout(() => {
          const evt = new CustomEvent('qgpt:focus-chat-input');
          window.dispatchEvent(evt);
        }, 100);
      }
    };

    const onResetToDefault = () => {
      // Hide all components and views first
      setActiveComponent(null);
      // Reset chat state to default (like clicking Clear and Reset)
      chatManager.resetForm();
      // Scroll to top
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    const onCloseComponent = () => {
      setActiveComponent(null);
      // Reset chat state when closing components to prevent chat outputs from persisting
      chatManager.resetForm();
    };


    window.addEventListener('qgpt:sidebar', onSidebar as EventListener);
    window.addEventListener('qgpt:open-chat', onOpenChat as EventListener);
    window.addEventListener('qgpt:reset-to-default', onResetToDefault as EventListener);
    window.addEventListener('qgpt:show-component', onShowComponent as EventListener);
    window.addEventListener('qgpt:close-component', onCloseComponent as EventListener);
    return () => {
      window.removeEventListener('qgpt:sidebar', onSidebar as EventListener);
      window.removeEventListener('qgpt:open-chat', onOpenChat as EventListener);
      window.removeEventListener('qgpt:reset-to-default', onResetToDefault as EventListener);
      window.removeEventListener('qgpt:show-component', onShowComponent as EventListener);
      window.removeEventListener('qgpt:close-component', onCloseComponent as EventListener);
    };
  }, [onShowComponent, chatManager, isMobile, sidebarOffset]);

  // Allow page to remain scrollable while chat input is fixed at the bottom
  useEffect(() => {
    // No scroll lock needed; ensure defaults are cleared
    document.body.style.overflow = '';
    document.documentElement.style.overflow = '';
    (document.documentElement as HTMLElement).style.overscrollBehavior = '';
    return () => {
      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
      (document.documentElement as HTMLElement).style.overscrollBehavior = '';
    };
  }, [chatManager.isProcessing, chatManager.isChatActive]);

  // When an answer finishes generating, bring the reader back to the top of it
  const wasProcessingRef = useRef(false);
  useEffect(() => {
    if (chatManager.isProcessing) {
      wasProcessingRef.current = true;
      return;
    }
    if (wasProcessingRef.current && chatManager.showSummary) {
      wasProcessingRef.current = false;
      const t = setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 300);
      return () => clearTimeout(t);
    }
  }, [chatManager.isProcessing, chatManager.showSummary]);

  // Audio functionality is now handled directly in ResponseSection component


  // Text size toggle state - using three-state system for consistency
  const [textSize, setTextSize] = useState<'small' | 'medium' | 'large'>('small');

  // Share functionality state
  const [isSharing, setIsSharing] = useState(false);
  const [shareUrl, setShareUrl] = useState<string>('');
  const [showShareSuccess, setShowShareSuccess] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [pendingShareModal, setPendingShareModal] = useState(false);


  // Content type selection state
  const [selectedContentTypes, setSelectedContentTypes] = useState({
    tafsir: true,
    hadith: false,
    webSearch: false,
    suggestedQuestions: false
  });

  // AI Response hook with text size state and content type selection
  const { askQuran } = useAIResponse(textSize, selectedContentTypes);

  // Handle question parameter from URL (from shared page)
  useEffect(() => {
    const questionParam = searchParams.get('question');
    if (questionParam && !hasProcessedUrlQuestion.current) {
      // Mark as processed to prevent duplicate processing
      hasProcessedUrlQuestion.current = true;

      // Decode the question
      const decodedQuestion = decodeURIComponent(questionParam);

      // Set the question in the input field
      chatManager.setContent(decodedQuestion);

      // Set the submitted question
      chatManager.setSubmittedQuestion(decodedQuestion);

      // Activate chat mode
      chatManager.setIsChatActive(true);

      // Clear any previous errors
      chatManager.setError('');

      // Handle content type parameters from URL
      const tafsirParam = searchParams.get('tafsir');
      const hadithParam = searchParams.get('hadith');
      const webSearchParam = searchParams.get('webSearch');
      const suggestedQuestionsParam = searchParams.get('suggestedQuestions');

      // Create content types object from URL parameters
      const urlContentTypes = {
        tafsir: tafsirParam === 'true',
        hadith: hadithParam === 'true',
        webSearch: webSearchParam === 'true',
        suggestedQuestions: suggestedQuestionsParam === 'true'
      };

      // Update content type selections based on URL parameters
      setSelectedContentTypes(urlContentTypes);

      // Process the question directly with the URL content types
      setTimeout(() => {
        askQuran(
          decodedQuestion,
          chatManager.setIsProcessing,
          chatManager.setSummary,
          chatManager.setShowSummary,
          chatManager.setError,
          chatManager.setDisplayedContent,
          () => { }, // setCurrentLanguage - no longer needed
          undefined, // setShowTranslateSection - no longer needed
          chatManager.setCurrentStep,
          urlContentTypes
        );
      }, 100);

      // Clear the URL parameter to prevent re-processing on refresh
      const url = new URL(window.location.href);
      url.searchParams.delete('question');
      window.history.replaceState({}, '', url.toString());
    }
  }, [searchParams, askQuran, chatManager, selectedContentTypes]);

  // Handle suggested question clicks from embedded HTML
  useEffect(() => {
    const handleEmbeddedSuggestedQuestionClick = (event: CustomEvent) => {
      const question = event.detail.question;
      if (question) {
        // Set the question in the input field
        chatManager.setContent(question);

        // Set the submitted question
        chatManager.setSubmittedQuestion(question);

        // Reset the form and start fresh with the new question
        chatManager.setSummary('');
        chatManager.setShowSummary(false);
        chatManager.setError('');
        chatManager.setCopied(false);
        chatManager.setDisplayedContent('');

        // Process the question directly
        askQuran(
          question,
          chatManager.setIsProcessing,
          chatManager.setSummary,
          chatManager.setShowSummary,
          chatManager.setError,
          chatManager.setDisplayedContent,
          () => { }, // setCurrentLanguage - no longer needed
          undefined, // setShowTranslateSection - no longer needed
          chatManager.setCurrentStep,
          selectedContentTypes,
        );

        chatManager.setIsChatActive(true);
      }
    };

    window.addEventListener('suggestedQuestionClick', handleEmbeddedSuggestedQuestionClick as EventListener);

    return () => {
      window.removeEventListener('suggestedQuestionClick', handleEmbeddedSuggestedQuestionClick as EventListener);
    };
  }, [chatManager, askQuran, selectedContentTypes]);

  // Audio management
  // Audio functionality is now handled directly in ResponseSection component

  // Open share modal when share URL is generated (same as mobile functionality)
  useEffect(() => {
    if (pendingShareModal && shareUrl && !isSharing) {
      setShowShareModal(true);
      setPendingShareModal(false);
    }
  }, [shareUrl, isSharing, pendingShareModal]);

  // AbortController for stopping operations
  const abortControllerRef = useRef<AbortController | null>(null);
  const isAbortingRef = useRef<boolean>(false);

  // Cleanup effect to abort any pending operations on unmount
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        try {
          abortControllerRef.current.abort();
        } catch (error) {
          // Ignore abort errors during cleanup
        }
      }
    };
  }, []);

  // Handle asking Quran with the new hook
  const handleAskQuran = useCallback(async () => {
    // Handle ask Quran request

    // Validate content before proceeding
    if (!chatManager.content || chatManager.content.trim().length === 0) {
      // Content is empty
      chatManager.setError('Question content is missing. Please try again.');
      return;
    }

    // Reset global abort state for new operation
    const abortManager = getGlobalAbortManager();
    abortManager.reset();
    console.log('handleAskQuran - Reset global abort state');

    // Abort any existing operation before starting a new one
    if (abortControllerRef.current) {
      try {
        abortControllerRef.current.abort();
      } catch (error) {
        // Ignore abort errors
      }
    }

    // Create new AbortController for this operation
    abortControllerRef.current = new AbortController();

    // Set the submitted question when user actually sends the message
    const questionText = chatManager.content.trim();
    chatManager.setSubmittedQuestion(questionText);

    try {
      await askQuran(
        questionText, // Use the same question text to ensure consistency
        chatManager.setIsProcessing,
        chatManager.setSummary,
        chatManager.setShowSummary,
        chatManager.setError,
        chatManager.setDisplayedContent,
        () => { }, // setCurrentLanguage - no longer needed
        undefined, // setShowTranslateSection - no longer needed
        chatManager.setCurrentStep,
        selectedContentTypes, // Pass content type selection
        abortControllerRef.current, // Pass AbortController
        () => abortManager.isAborted() // Pass abort check function
      );

      // Only proceed if operation wasn't aborted
      if (!isAbortingRef.current) {
        // Translation feature removed - no caching needed

        chatManager.setIsChatActive(true);
        // Question processed successfully
      }
    } catch (error) {
      // Don't show error if operation was aborted
      if (error instanceof Error && error.name === 'AbortError') {
        return;
      }
      // Error in handleAskQuran
      chatManager.setError('Failed to process question. Please try again.');
    } finally {
      // Clear the abort controller reference
      abortControllerRef.current = null;
    }
  }, [askQuran, chatManager, selectedContentTypes]);

  // Handle stopping operations
  const handleStopOperation = useCallback(() => {
    console.log('handleStopOperation called');

    // Use global abort manager
    const abortManager = getGlobalAbortManager();
    abortManager.setAborted(true);

    // Reset processing state immediately
    chatManager.setIsProcessing(false);
    chatManager.setError('');

    // Return to home page (hero section) when operation is aborted
    chatManager.setIsChatActive(false);

    // Clear the controller reference immediately to prevent further operations
    abortControllerRef.current = null;
    console.log('handleStopOperation - Cleared abortControllerRef.current and returned to home page');
  }, [chatManager]);

  // Handle suggested question clicks
  const handleSuggestedQuestionClick = useCallback((question: string) => {
    // Suggested question clicked

    // IMMEDIATELY update the input field content so user can see their question
    chatManager.setContent(question);

    // Set the submitted question so it shows in the response section
    chatManager.setSubmittedQuestion(question);

    // Reset the form and start fresh with the new question
    chatManager.setSummary('');
    chatManager.setShowSummary(false);
    chatManager.setError('');
    chatManager.setCopied(false);
    chatManager.setDisplayedContent('');
    // Language will be set by askQuran based on detected language

    // Audio is now handled in ResponseSection component

    // Set content and immediately process - use a more direct approach
    // Instead of relying on state updates, pass the question directly
    const processQuestionDirectly = async (questionText: string) => {
      // Processing suggested question directly

      if (!questionText || questionText.trim().length === 0) {
        // Question text is empty
        chatManager.setError('Invalid question. Please try again.');
        return;
      }

      // Reset aborting flag
      isAbortingRef.current = false;

      // Abort any existing operation before starting a new one
      if (abortControllerRef.current) {
        try {
          abortControllerRef.current.abort();
        } catch (error) {
          // Ignore abort errors
        }
      }

      // Create new AbortController for this operation
      abortControllerRef.current = new AbortController();

      // Get global abort manager
      const abortManager = getGlobalAbortManager();

      try {
        // Call askQuran directly with the question text
        await askQuran(
          questionText,
          chatManager.setIsProcessing,
          chatManager.setSummary,
          chatManager.setShowSummary,
          chatManager.setError,
          chatManager.setDisplayedContent,
          () => { }, // setCurrentLanguage - no longer needed
          undefined, // setShowTranslateSection - no longer needed
          chatManager.setCurrentStep,
          selectedContentTypes, // Pass content type selection
          abortControllerRef.current, // Pass AbortController
          () => abortManager.isAborted() // Pass abort check function
        );

        // Only proceed if operation wasn't aborted
        if (!isAbortingRef.current) {
          chatManager.setIsChatActive(true);
          // Content state is already updated above, no need to update again
          // Question processed successfully
        }
      } catch (error) {
        // Don't show error if operation was aborted
        if (error instanceof Error && error.name === 'AbortError') {
          return;
        }
        // Error processing suggested question
        chatManager.setError('Failed to process question. Please try again.');
      } finally {
        // Clear the abort controller reference
        abortControllerRef.current = null;
      }
    };

    // Process the question immediately without waiting for state updates
    processQuestionDirectly(question);
  }, [chatManager, askQuran, selectedContentTypes]);

  // Handle copying AI content using the standardized copyAIContentOnly function
  const handleCopyAIContent = useCallback(async () => {
    await copyAIContentOnly(
      chatManager.displayedContent || chatManager.summary,
      chatManager.summary,
      chatManager.setCopied
    );

    // Track copy event
    if (typeof window !== 'undefined' && (window as any).gtag) {
      (window as any).gtag('event', 'content_copied', {
        event_category: 'engagement',
        event_label: 'copy_ai_content',
        custom_parameter_1: chatManager.submittedQuestion ? chatManager.submittedQuestion.substring(0, 100) : 'unknown_question'
      });
    }
  }, [chatManager, copyAIContentOnly]);

  // Reset share URL when question or content changes
  useEffect(() => {
    setShareUrl('');
    setShowShareModal(false);
    setPendingShareModal(false);
  }, [chatManager.submittedQuestion, chatManager.displayedContent, chatManager.summary]);


  // Handle sharing AI content
  const handleShareContent = useCallback(async () => {
    if (!chatManager.submittedQuestion || (!chatManager.displayedContent && !chatManager.summary)) {
      return;
    }

    setIsSharing(true);
    setShowShareSuccess(false);

    try {
      // Prepare the content for sharing - remove suggested questions
      let responseContent = chatManager.displayedContent || chatManager.summary;

      // Create a temporary DOM element to parse and clean the content
      const tempDiv = document.createElement('div');
      tempDiv.innerHTML = responseContent;

      // Remove suggested questions sections from shared content
      const suggestedQuestionsElements = tempDiv.querySelectorAll('.suggested-questions-section, .related-questions-section, [class*="suggested-question"], [data-suggested-question]');
      suggestedQuestionsElements.forEach(element => element.remove());

      // Get the cleaned content
      responseContent = tempDiv.innerHTML;

      const title = chatManager.submittedQuestion.length > 50
        ? chatManager.submittedQuestion.substring(0, 50) + '...'
        : chatManager.submittedQuestion;

      // Call the share API (no-cache to avoid any stale intermediaries)
      const response = await fetch('/api/share', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          question: chatManager.submittedQuestion,
          response: responseContent,
          title: title
        }),
        cache: 'no-store'
      });

      if (!response.ok) {
        throw new Error('Failed to create share link');
      }

      const data = await response.json();
      setShareUrl(data.shareUrl);

      // Track share creation in Google Analytics
      if (typeof window !== 'undefined' && (window as any).gtag) {
        (window as any).gtag('event', 'content_shared', {
          event_category: 'engagement',
          event_label: 'share_created',
          custom_parameter_1: chatManager.submittedQuestion.substring(0, 100), // First 100 chars of question
          custom_parameter_2: 'main_page'
        });
      }

      // Copy the share URL to clipboard
      await navigator.clipboard.writeText(data.shareUrl);

      // Show success feedback
      setShowShareSuccess(true);
      setTimeout(() => setShowShareSuccess(false), 3000);

    } catch (error) {
      // You could add a toast notification here for error feedback
    } finally {
      setIsSharing(false);
    }
  }, [chatManager.submittedQuestion, chatManager.displayedContent, chatManager.summary]);

  // Handle text size toggle - cycle through three states
  const handleTextSizeToggle = useCallback(() => {
    const sizes: ('small' | 'medium' | 'large')[] = ['small', 'medium', 'large'];
    const currentIndex = sizes.indexOf(textSize);
    const nextIndex = (currentIndex + 1) % sizes.length;
    setTextSize(sizes[nextIndex]);
  }, [textSize]);

  // Handle content type change
  const handleContentTypeChange = useCallback((contentTypes: {
    tafsir: boolean;
    hadith: boolean;
    webSearch: boolean;
    suggestedQuestions: boolean;
  }) => {
    setSelectedContentTypes(contentTypes);
  }, []);

  // Update existing tafsir content when text size changes
  useEffect(() => {
    const updateExistingTafsirTextSize = () => {
      // Update tafsir content headers
      const tafsirHeaders = document.querySelectorAll('.tafsir-content h5');
      tafsirHeaders.forEach(header => {
        header.className = header.className.replace(/text-(xs|sm|base|lg|xl)/g, '');
        header.classList.add(textSize === 'large' ? 'text-lg' : textSize === 'medium' ? 'text-base' : 'text-sm');
      });

      // Update tafsir author names
      const tafsirAuthors = document.querySelectorAll('.tafsir-content h5 span');
      tafsirAuthors.forEach(author => {
        author.className = author.className.replace(/text-(xs|sm|base|lg|xl)/g, '');
        author.classList.add(textSize === 'large' ? 'text-base' : textSize === 'medium' ? 'text-sm' : 'text-xs');
        author.classList.add('md:text-base', 'md:text-sm');
      });

      // Update tafsir content text
      const tafsirContentDivs = document.querySelectorAll('.tafsir-content .text-gray-700');
      tafsirContentDivs.forEach(contentDiv => {
        contentDiv.className = contentDiv.className.replace(/text-(xs|sm|base|lg|xl)/g, '');
        contentDiv.classList.add(textSize === 'large' ? 'text-base' : textSize === 'medium' ? 'text-sm' : 'text-xs');
        contentDiv.classList.add('md:text-base', 'md:text-sm');
      });

      // Update AI Explanation sections
      const aiExplanationHeaders = document.querySelectorAll('.ai-explanation-section h4');
      aiExplanationHeaders.forEach(header => {
        header.className = header.className.replace(/text-(xs|sm|base|lg|xl)/g, '');
        header.classList.add(textSize === 'large' ? 'text-2xl' : textSize === 'medium' ? 'text-xl' : 'text-lg');
      });

      const aiExplanationContent = document.querySelectorAll('.ai-explanation-section .text-gray-700');
      aiExplanationContent.forEach(content => {
        content.className = content.className.replace(/text-(xs|sm|base|lg|xl)/g, '');
        content.classList.add(textSize === 'large' ? 'text-lg' : textSize === 'medium' ? 'text-base' : 'text-sm');
      });

      // Update Authentic Tafsir sections
      const authenticTafsirHeaders = document.querySelectorAll('.authentic-tafsir-section h4');
      authenticTafsirHeaders.forEach(header => {
        header.className = header.className.replace(/text-(xs|sm|base|lg|xl)/g, '');
        header.classList.add(textSize === 'large' ? 'text-2xl' : textSize === 'medium' ? 'text-xl' : 'text-lg');
      });

      const authenticTafsirContent = document.querySelectorAll('.authentic-tafsir-section .text-gray-700');
      authenticTafsirContent.forEach(content => {
        content.className = content.className.replace(/text-(xs|sm|base|lg|xl)/g, '');
        content.classList.add(textSize === 'large' ? 'text-lg' : textSize === 'medium' ? 'text-base' : 'text-sm');
      });

      // Update main Tafsir section headers
      const mainTafsirHeaders = document.querySelectorAll('.tafsir-section h3');
      mainTafsirHeaders.forEach(header => {
        header.className = header.className.replace(/text-(xs|sm|base|lg|xl|2xl|3xl)/g, '');
        header.classList.add(textSize === 'large' ? 'text-3xl' : textSize === 'medium' ? 'text-2xl' : 'text-xl');
        header.classList.add('md:text-4xl', 'md:text-3xl', 'md:text-2xl');
      });

      const mainTafsirDescriptions = document.querySelectorAll('.tafsir-section p');
      mainTafsirDescriptions.forEach(desc => {
        desc.className = desc.className.replace(/text-(xs|sm|base|lg|xl)/g, '');
        desc.classList.add(textSize === 'large' ? 'text-lg' : textSize === 'medium' ? 'text-base' : 'text-sm');
      });

      // Update ayah content text sizes
      const ayahBoxes = document.querySelectorAll('.stylish-ayah-reference');
      ayahBoxes.forEach(ayahBox => {
        // Update ayah text content
        const ayahText = ayahBox.querySelector('blockquote');
        if (ayahText) {
          ayahText.className = ayahText.className.replace(/text-(xs|sm|base|lg|xl|2xl|md:text-xs|md:text-sm|md:text-base|md:text-lg|md:text-xl|md:text-2xl)/g, '');
          if (textSize === 'large') {
            ayahText.classList.add('text-xl', 'md:text-2xl');
          } else if (textSize === 'medium') {
            ayahText.classList.add('text-lg', 'md:text-xl');
          } else {
            ayahText.classList.add('text-base', 'md:text-lg');
          }
        }

        // Update ayah headers
        const ayahHeader = ayahBox.querySelector('h3');
        if (ayahHeader) {
          ayahHeader.className = ayahHeader.className.replace(/text-(xs|sm|base|lg|xl|md:text-xs|md:text-sm|md:text-base|md:text-lg|md:text-xl)/g, '');
          if (textSize === 'large') {
            ayahHeader.classList.add('text-base', 'md:text-lg');
          } else if (textSize === 'medium') {
            ayahHeader.classList.add('text-sm', 'md:text-base');
          } else {
            ayahHeader.classList.add('text-xs', 'md:text-sm');
          }
        }

        // Update ayah verse number
        const ayahVerse = ayahBox.querySelector('p');
        if (ayahVerse) {
          ayahVerse.className = ayahVerse.className.replace(/text-(xs|sm|base|lg|xl|md:text-xs|md:text-sm|md:text-base|md:text-lg|md:text-xl)/g, '');
          if (textSize === 'large') {
            ayahVerse.classList.add('text-sm', 'md:text-base');
          } else if (textSize === 'medium') {
            ayahVerse.classList.add('text-xs', 'md:text-sm');
          } else {
            ayahVerse.classList.add('text-xs');
          }
        }
      });

      // Update hadith text sizes
      const hadithBoxes = document.querySelectorAll('.stylish-hadith-reference');
      hadithBoxes.forEach(hadithBox => {
        // Update book name and hadith number - match ayah header sizing
        const bookName = hadithBox.querySelector('span.font-medium');
        if (bookName) {
          bookName.className = bookName.className.replace(/text-(xs|sm|base|lg|xl|md:text-xs|md:text-sm|md:text-base|md:text-lg|md:text-xl)/g, '');
          if (textSize === 'large') {
            bookName.classList.add('text-base', 'md:text-lg');
          } else if (textSize === 'medium') {
            bookName.classList.add('text-sm', 'md:text-base');
          } else {
            bookName.classList.add('text-xs', 'md:text-sm');
          }
        }

        // Update hadith number - match ayah header sizing
        const hadithNumber = hadithBox.querySelector('span.text-xs');
        if (hadithNumber) {
          hadithNumber.className = hadithNumber.className.replace(/text-(xs|sm|base|lg|xl|md:text-xs|md:text-sm|md:text-base|md:text-lg|md:text-xl)/g, '');
          if (textSize === 'large') {
            hadithNumber.classList.add('text-base', 'md:text-lg');
          } else if (textSize === 'medium') {
            hadithNumber.classList.add('text-sm', 'md:text-base');
          } else {
            hadithNumber.classList.add('text-xs', 'md:text-sm');
          }
        }

        // Update status badge - use a more reliable selector
        const statusBadge = hadithBox.querySelector('span[class*="px-2"][class*="py-0"]');
        if (statusBadge) {
          statusBadge.className = statusBadge.className.replace(/text-(xs|sm|base|lg|xl|md:text-xs|md:text-sm|md:text-base|md:text-lg|md:text-xl)/g, '');
          if (textSize === 'large') {
            statusBadge.classList.add('text-base', 'md:text-lg');
          } else if (textSize === 'medium') {
            statusBadge.classList.add('text-sm', 'md:text-base');
          } else {
            statusBadge.classList.add('text-xs', 'md:text-sm');
          }
        }

        // Update hadith text - professional sizing
        const hadithText = hadithBox.querySelector('.hadith-text-english, .hadith-text-arabic');
        if (hadithText) {
          hadithText.className = hadithText.className.replace(/text-(xs|sm|base|lg|xl|2xl|md:text-xs|md:text-sm|md:text-base|md:text-lg|md:text-xl|md:text-2xl)/g, '');
          if (textSize === 'large') {
            hadithText.classList.add('text-lg', 'md:text-xl');
          } else if (textSize === 'medium') {
            hadithText.classList.add('text-base', 'md:text-lg');
          } else {
            hadithText.classList.add('text-sm', 'md:text-base');
          }
        }

        // Update narrator text - match ayah header sizing
        const narrator = hadithBox.querySelector('.hadith-narrator');
        if (narrator) {
          narrator.className = narrator.className.replace(/text-(xs|sm|base|lg|xl|md:text-xs|md:text-sm|md:text-base|md:text-lg|md:text-xl)/g, '');
          if (textSize === 'large') {
            narrator.classList.add('text-base', 'md:text-lg');
          } else if (textSize === 'medium') {
            narrator.classList.add('text-sm', 'md:text-base');
          } else {
            narrator.classList.add('text-xs', 'md:text-sm');
          }
        }

        // Update AI summary - match AI content sizing exactly
        const aiSummary = hadithBox.querySelector('.hadith-ai-summary');
        if (aiSummary) {
          // Check if the element already has the correct text size class
          const expectedClass = textSize === 'large' ? 'text-xl' : textSize === 'medium' ? 'text-lg' : 'text-base';
          if (!aiSummary.classList.contains(expectedClass)) {
            // Remove all text size classes more thoroughly
            aiSummary.className = aiSummary.className.replace(/\btext-(xs|sm|base|lg|xl|2xl)\b/g, '');
            aiSummary.className = aiSummary.className.replace(/\bmd:text-(xs|sm|base|lg|xl|2xl)\b/g, '');
            // Clean up extra spaces
            aiSummary.className = aiSummary.className.replace(/\s+/g, ' ').trim();
            // Add the new class and ensure consistent color
            aiSummary.classList.add(expectedClass);
            // Ensure consistent color with main content
            aiSummary.classList.add('text-gray-700', 'dark:text-gray-300');
          }
        }
      });

      // STRICTLY update combined explanations for ayahs - uniform text size everywhere
      // Force update ALL combined explanations to ensure absolute consistency
      const combinedExplanations = document.querySelectorAll('.combined-explanation');
      const expectedClass = textSize === 'large' ? 'text-xl' : textSize === 'medium' ? 'text-lg' : 'text-base';
      combinedExplanations.forEach(explanation => {
        // Always remove ALL text size classes first (even if it has the expected class, to ensure no conflicts)
        explanation.className = explanation.className.replace(/\btext-(xs|sm|base|lg|xl|2xl|3xl|4xl)\b/g, '');
        explanation.className = explanation.className.replace(/\bmd:text-(xs|sm|base|lg|xl|2xl|3xl|4xl)\b/g, '');
        // Clean up extra spaces
        explanation.className = explanation.className.replace(/\s+/g, ' ').trim();
        // Add the new class - STRICTLY uniform
        explanation.classList.add(expectedClass);
        // Ensure consistent color and styling
        explanation.classList.add('text-gray-700', 'dark:text-gray-300', 'leading-relaxed');
        // Force the font size to match the class by clearing any inline styles that might override
        (explanation as HTMLElement).style.fontSize = '';
      });

      // STRICTLY update hadith AI summaries - uniform text size everywhere
      const hadithSummaries = document.querySelectorAll('.hadith-ai-summary');
      hadithSummaries.forEach(summary => {
        // Always remove ALL text size classes first
        summary.className = summary.className.replace(/\btext-(xs|sm|base|lg|xl|2xl|3xl|4xl)\b/g, '');
        summary.className = summary.className.replace(/\bmd:text-(xs|sm|base|lg|xl|2xl|3xl|4xl)\b/g, '');
        // Clean up extra spaces
        summary.className = summary.className.replace(/\s+/g, ' ').trim();
        // Add the new class - STRICTLY uniform (same as combined explanations)
        summary.classList.add(expectedClass);
        // Ensure consistent color and styling
        summary.classList.add('text-gray-700', 'dark:text-gray-300', 'leading-relaxed');
        // Force the font size to match the class
        (summary as HTMLElement).style.fontSize = '';
      });

      // Update suggested questions text sizes
      const suggestedQuestionItems = document.querySelectorAll('.suggested-question-item p');
      suggestedQuestionItems.forEach(questionItem => {
        const expectedClass = textSize === 'large' ? 'text-xl' : textSize === 'medium' ? 'text-lg' : 'text-base';
        if (!questionItem.classList.contains(expectedClass)) {
          questionItem.className = questionItem.className.replace(/text-(xs|sm|base|lg|xl|2xl)/g, '');
          questionItem.classList.add(expectedClass);
        }
      });
    };

    // Run the update function immediately and with a single delay to handle re-renders
    updateExistingTafsirTextSize();

    // Single delay to handle any async re-renders
    setTimeout(() => updateExistingTafsirTextSize(), 100);
  }, [textSize]);


  // Audio management functions are now handled directly in ResponseSection component

  // Islamic Data State
  const [islamicData, setIslamicData] = useState<any>(null);

  // Fetch Islamic Data
  useEffect(() => {
    const fetchIslamicData = async (lat?: number, lng?: number) => {
      try {
        // Try cache first (but only if no new location provided)
        if (!lat && !lng) {
          const cachedData = localStorage.getItem('quran-gpt-islamic-data');
          const cacheTime = localStorage.getItem('quran-gpt-islamic-data-time');
          if (cachedData && cacheTime) {
            const cacheAge = Date.now() - parseInt(cacheTime);
            if (cacheAge < 15 * 60 * 1000) { // 15 mins cache
              setIslamicData(JSON.parse(cachedData));
              return;
            }
          }
        }

        // Build URL with optional location params
        let url = '/api/islamic-data';
        if (lat !== undefined && lng !== undefined) {
          url += `?lat=${lat}&lng=${lng}&useLocation=true`;
        }

        const res = await fetch(url);
        if (res.ok) {
          const data = await res.json();
          setIslamicData(data);
          localStorage.setItem('quran-gpt-islamic-data', JSON.stringify(data));
          localStorage.setItem('quran-gpt-islamic-data-time', Date.now().toString());
        }
      } catch (e) {
        console.error("Failed to fetch Islamic data", e);
      }
    };

    // Fetch Islamic data with location tracing disabled
    fetchIslamicData();
  }, []);

  // Seasonal greeting shown above the hero title
  const getGreetingMessage = useCallback(() => {
    if (!islamicData?.hijri) return null;

    const hijriMonth = parseInt(islamicData.hijri.month.number);
    const hijriDay = parseInt(islamicData.hijri.day);
    const isEidFitr = hijriMonth === 10 && hijriDay >= 1 && hijriDay <= 3;
    const isEidAdha = hijriMonth === 12 && hijriDay >= 10 && hijriDay <= 13;
    if (!isEidFitr && !isEidAdha) return null;

    return (
      <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-amber-200 dark:border-amber-500/20 bg-amber-50 dark:bg-amber-500/10 text-sm font-medium text-amber-700 dark:text-amber-300">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
        Eid Mubarak
      </span>
    );
  }, [islamicData]);

  const openShare = useCallback(() => {
    if (typeof window !== 'undefined' && (window as any).gtag) {
      (window as any).gtag('event', 'share_button_click', {
        event_category: 'engagement',
        event_label: 'share_button',
        custom_parameter_1: chatManager.submittedQuestion ? chatManager.submittedQuestion.substring(0, 100) : 'unknown_question',
        custom_parameter_2: isMobile ? 'mobile_action_bar' : 'desktop_action_bar'
      });
    }
    if (shareUrl) {
      setShowShareModal(true);
    } else {
      setPendingShareModal(true);
      handleShareContent();
    }
  }, [chatManager.submittedQuestion, isMobile, shareUrl, handleShareContent]);

  const textSizeLabel = textSize === 'large' ? 'Large' : textSize === 'medium' ? 'Medium' : 'Small';
  const bodyTextClass = textSize === 'large' ? 'text-xl' : textSize === 'medium' ? 'text-lg' : 'text-base';
  const showAnswer = !chatManager.isProcessing && chatManager.showSummary;

  return (
    <>
      {/* Microsoft Clarity */}
      <Script id="clarity" strategy="afterInteractive">
        {`
          (function(c,l,a,r,i,t,y){
            c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
            t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
            y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
          })(window, document, "clarity", "script", "mhnlj5neqn");
        `}
      </Script>

      {/* Google Analytics */}
      <Script
        src="https://www.googletagmanager.com/gtag/js?id=G-NMNGXPDXNK"
        strategy="afterInteractive"
      />
      <Script id="google-analytics" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('config', 'G-NMNGXPDXNK');
        `}
      </Script>

      <div
        className="min-h-screen bg-gray-50 dark:bg-gray-950 relative overflow-x-clip transition-[padding] duration-300"
        style={{ paddingLeft: isMobile ? 0 : sidebarOffset }}
      >
        {/* Desktop sidebar */}
        {!isMobile && <VerticalActionBar />}

        {/* Mobile top bar */}
        <MinimalHeader />

        {/* Hero, input and footer */}
        {!activeComponent && (
          <ChatSection
            getGreetingMessage={getGreetingMessage}
            content={chatManager.content}
            setContent={chatManager.setContent}
            askQuran={handleAskQuran}
            resetForm={chatManager.resetForm}
            isProcessing={chatManager.isProcessing}
            error={chatManager.error}
            showSummary={chatManager.showSummary}
            selectedContentTypes={selectedContentTypes}
            onContentTypeChange={handleContentTypeChange}
            onStopOperation={handleStopOperation}
          />
        )}

        {/* Secondary views */}
        {activeComponent === 'read-quran' && (
          <div className="relative z-10 pt-14 sm:pt-0 pb-8">
            <ReadQuran key="read-quran" />
          </div>
        )}

        {/* Progress and answer */}
        {!activeComponent && (chatManager.isProcessing || chatManager.showSummary) && (
          <main className="relative z-10 pt-16 sm:pt-6 pb-56">
            <div className="w-full px-3 sm:px-8">
            <div className="w-full max-w-3xl mx-auto">
              {chatManager.isProcessing && (
                <div className="py-6 sm:py-10">
                  <ProgressIndicator
                    currentStep={chatManager.currentStep}
                    selectedContentTypes={selectedContentTypes}
                    question={chatManager.submittedQuestion || chatManager.content}
                    textSize={textSize}
                  />
                </div>
              )}

              {showAnswer && (
                <div className="relative">
                  {/* Answer actions */}
                  <div
                    className="fixed z-30 right-3 sm:right-5 top-1/2 -translate-y-1/2 flex flex-col items-center gap-1 p-1 rounded-xl bg-white/90 dark:bg-gray-900/90 backdrop-blur-md border border-gray-200 dark:border-gray-800 shadow-sm"
                    role="toolbar"
                    aria-label="Answer actions"
                  >
                    <button
                      onClick={openShare}
                      disabled={isSharing}
                      className="flex items-center justify-center w-9 h-9 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-white dark:hover:bg-gray-800 transition-colors disabled:opacity-60 disabled:cursor-wait focus-ring"
                      title={showShareSuccess ? 'Share link copied' : 'Share answer'}
                      aria-label="Share answer"
                    >
                      {isSharing ? (
                        <span className="w-4 h-4 rounded-full border-2 border-gray-300 border-t-amber-500 animate-spin" />
                      ) : showShareSuccess ? (
                        <svg className="w-[18px] h-[18px] text-amber-600 dark:text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                      ) : (
                        <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M4 12v7a1 1 0 001 1h14a1 1 0 001-1v-7M16 6l-4-4m0 0L8 6m4-4v13" /></svg>
                      )}
                    </button>
                    <button
                      onClick={handleTextSizeToggle}
                      className="flex items-center justify-center w-9 h-9 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-white dark:hover:bg-gray-800 transition-colors focus-ring"
                      title={`Text size: ${textSizeLabel}`}
                      aria-label={`Text size: ${textSizeLabel}. Click to change`}
                    >
                      <span className="font-serif leading-none text-[15px]">A<span className="text-[11px]">a</span></span>
                    </button>
                  </div>

                  <div className="space-y-8 pt-2 sm:pt-8 pr-12 sm:pr-14 xl:pr-0">
                    {chatManager.submittedQuestion && (
                      <motion.div
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.3, ease: 'easeOut' }}
                        className="question-card"
                      >
                        <div className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1.5">Your question</div>
                        <div className={`text-gray-900 dark:text-gray-100 leading-relaxed font-medium ${bodyTextClass}`}>
                          {chatManager.submittedQuestion}
                        </div>
                      </motion.div>
                    )}

                    <div
                      className={`relative text-gray-700 dark:text-gray-300 space-y-6 leading-relaxed ${bodyTextClass}`}
                      dangerouslySetInnerHTML={{ __html: processContentLinks(chatManager.displayedContent || chatManager.summary) }}
                    />
                  </div>
                </div>
              )}

              {showAnswer && chatManager.displayedContent && (
                <div className="pr-12 sm:pr-14 xl:pr-0">
                  <SourcesSection content={chatManager.displayedContent} textSize={textSize} />
                </div>
              )}
            </div>
            </div>
          </main>
        )}

        <ServiceWorkerRegistration />
        <DynamicThemeColor />
      </div>

      <ShareModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        shareUrl={shareUrl}
        title={chatManager.submittedQuestion?.length ? (chatManager.submittedQuestion.length > 50 ? chatManager.submittedQuestion.substring(0, 50) + '...' : chatManager.submittedQuestion) : 'QuranGPT Response'}
        question={chatManager.submittedQuestion || ''}
        isCreatingShare={isSharing}
      />
    </>
  );
}

export default function Home() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-gray-50 dark:bg-gray-950 flex items-center justify-center">
        <div className="w-6 h-6 rounded-full border-2 border-gray-300 dark:border-gray-700 border-t-amber-500 animate-spin" />
      </div>
    }>
      <HomeContent />
    </Suspense>
  );
}
