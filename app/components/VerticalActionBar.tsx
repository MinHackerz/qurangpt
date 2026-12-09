'use client';

import { useEffect, useId, useState } from 'react';
import { motion } from 'framer-motion';
import { useTheme } from '../contexts/ThemeContext';
import { SunIcon, MoonIcon } from '@heroicons/react/24/outline';

const COLLAPSED_WIDTH = 72;
const EXPANDED_WIDTH = 232;

export default function VerticalActionBar() {
  const { resolvedTheme, setTheme } = useTheme();
  const [isExpanded, setIsExpanded] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const [activeButton, setActiveButton] = useState<string>('ask-quran');

  const width = isExpanded ? EXPANDED_WIDTH : COLLAPSED_WIDTH;

  // Restore sidebar state from sessionStorage
  useEffect(() => {
    setIsMounted(true);
    try {
      const saved = sessionStorage.getItem('quran-gpt-sidebar-expanded');
      if (saved) setIsExpanded(JSON.parse(saved));
    } catch {
      // ignore storage errors
    }
  }, []);

  // Persist sidebar state
  useEffect(() => {
    if (!isMounted) return;
    try {
      sessionStorage.setItem('quran-gpt-sidebar-expanded', JSON.stringify(isExpanded));
    } catch {
      // ignore storage errors
    }
  }, [isExpanded, isMounted]);

  // Broadcast sidebar width so the layout can offset itself
  useEffect(() => {
    const dispatch = () =>
      window.dispatchEvent(new CustomEvent('qgpt:sidebar', { detail: { width } }));
    dispatch();
    const raf = requestAnimationFrame(dispatch);
    return () => cancelAnimationFrame(raf);
  }, [width]);

  // Keep active state in sync and answer width requests
  useEffect(() => {
    const onShowComponent = (e: any) => {
      const component = e?.detail?.component as string;
      if (component) setActiveButton(component);
    };
    const onResetToDefault = () => setActiveButton('ask-quran');
    const onRequestSidebarWidth = () =>
      window.dispatchEvent(new CustomEvent('qgpt:sidebar', { detail: { width } }));

    window.addEventListener('qgpt:show-component', onShowComponent as EventListener);
    window.addEventListener('qgpt:reset-to-default', onResetToDefault as EventListener);
    window.addEventListener('qgpt:request-sidebar-width', onRequestSidebarWidth as EventListener);
    return () => {
      window.removeEventListener('qgpt:show-component', onShowComponent as EventListener);
      window.removeEventListener('qgpt:reset-to-default', onResetToDefault as EventListener);
      window.removeEventListener('qgpt:request-sidebar-width', onRequestSidebarWidth as EventListener);
    };
  }, [width]);

  if (!isMounted) {
    return (
      <div
        className="hidden sm:block fixed left-0 top-0 bottom-0 z-[60] bg-white dark:bg-gray-950 border-r border-gray-200/80 dark:border-gray-800/80"
        style={{ width: COLLAPSED_WIDTH }}
      />
    );
  }

  const isDark = resolvedTheme === 'dark';

  return (
    <motion.nav
      aria-label="Primary"
      initial={false}
      animate={{ width }}
      transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
      className="hidden sm:flex fixed left-0 top-0 bottom-0 z-[60] flex-col overflow-hidden bg-white dark:bg-gray-950 border-r border-gray-200/80 dark:border-gray-800/80"
    >
      {/* Brand - the mark stays put; the name fades in when expanded */}
      <div className="h-16 mt-2 px-4 flex items-center flex-shrink-0">
        <button
          onClick={() => window.dispatchEvent(new CustomEvent('qgpt:reset-to-default'))}
          className="flex items-center gap-3 h-10 w-full rounded-lg focus-ring"
          aria-label="QuranGPT home"
        >
          <span className="w-10 h-10 flex items-center justify-center flex-shrink-0">
            <BrandMark size={30} />
          </span>
          <motion.span
            initial={false}
            animate={{ opacity: isExpanded ? 1 : 0 }}
            transition={{ duration: 0.15, delay: isExpanded ? 0.08 : 0 }}
            className="text-[15px] font-semibold tracking-tight text-gray-900 dark:text-white whitespace-nowrap"
            aria-hidden={!isExpanded}
          >
            QuranGPT
          </motion.span>
        </button>
      </div>

      {/* Navigation */}
      <div className="flex-1 flex flex-col gap-1 pt-4 px-4 overflow-y-auto overflow-x-hidden">
        <NavButton
          isActive={activeButton === 'ask-quran'}
          onClick={() => window.dispatchEvent(new CustomEvent('qgpt:reset-to-default'))}
          icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" /></svg>}
          label="Ask Quran"
          isExpanded={isExpanded}
        />
        <NavButton
          isActive={activeButton === 'read-quran'}
          onClick={() => window.dispatchEvent(new CustomEvent('qgpt:show-component', { detail: { component: 'read-quran' } }))}
          icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" /></svg>}
          label="Read Quran"
          isExpanded={isExpanded}
        />
      </div>

      {/* Utilities - same icon column as the nav, so nothing shifts on toggle */}
      <div className="flex flex-col gap-1 pb-4 px-4 flex-shrink-0 overflow-hidden">
        <NavButton
          isActive={false}
          onClick={() => setTheme(isDark ? 'light' : 'dark')}
          icon={isDark ? <SunIcon className="w-5 h-5" /> : <MoonIcon className="w-5 h-5" />}
          label={isDark ? 'Light mode' : 'Dark mode'}
          isExpanded={isExpanded}
        />
        <NavButton
          isActive={false}
          onClick={() => setIsExpanded(!isExpanded)}
          icon={
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4" width="18" height="16" rx="3" />
              <path d="M9 4v16" />
              <path d={isExpanded ? 'M15.5 10l-2 2 2 2' : 'M13.5 10l2 2-2 2'} />
            </svg>
          }
          label="Collapse sidebar"
          tooltip="Expand sidebar"
          isExpanded={isExpanded}
          ariaExpanded={isExpanded}
        />
      </div>
    </motion.nav>
  );
}

/** QuranGPT mark: an open Quran beneath the Rub el Hizb star. Mirrors /public/icon.svg. */
export function BrandMark({ size = 28 }: { size?: number }) {
  const gradientId = `qgpt-mark-${useId().replace(/:/g, '')}`;
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden="true" className="flex-shrink-0 rounded-[22%] shadow-sm shadow-amber-700/20">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#F59E0B" />
          <stop offset="1" stopColor="#B45309" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="116" fill={`url(#${gradientId})`} />
      <g transform="translate(256 146)" fill="#fff">
        <rect x="-50" y="-50" width="100" height="100" />
        <rect x="-50" y="-50" width="100" height="100" transform="rotate(45)" />
      </g>
      <g fill="#fff">
        <path d="M244 262 C 206 236 156 226 100 232 V 396 C 156 390 206 400 244 424 Z" />
        <path d="M268 262 C 306 236 356 226 412 232 V 396 C 356 390 306 400 268 424 Z" />
      </g>
    </svg>
  );
}

function NavButton({
  isActive,
  onClick,
  icon,
  label,
  tooltip,
  isExpanded,
  ariaExpanded,
}: {
  isActive: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  tooltip?: string;
  isExpanded: boolean;
  ariaExpanded?: boolean;
}) {
  const collapsedLabel = tooltip ?? label;
  return (
    <button
      onClick={(e) => { e.preventDefault(); onClick(); }}
      title={!isExpanded ? collapsedLabel : undefined}
      aria-label={isExpanded ? label : collapsedLabel}
      aria-current={isActive ? 'page' : undefined}
      aria-expanded={ariaExpanded}
      className={`
        group relative flex items-center gap-3 h-10 w-full px-2.5 rounded-lg transition-colors duration-150 focus-ring
        ${isActive
          ? 'text-amber-900 bg-amber-50 dark:text-amber-100 dark:bg-amber-400/10'
          : 'text-gray-500 hover:text-gray-900 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-white dark:hover:bg-white/5'}
      `}
    >
      <span className={`flex-shrink-0 ${isActive ? 'text-amber-600 dark:text-amber-400' : ''}`}>{icon}</span>
      <motion.span
        initial={false}
        animate={{ opacity: isExpanded ? 1 : 0 }}
        transition={{ duration: 0.15, delay: isExpanded ? 0.08 : 0 }}
        className={`text-sm whitespace-nowrap ${isActive ? 'font-medium' : 'font-normal'}`}
        aria-hidden="true"
      >
        {label}
      </motion.span>
    </button>
  );
}
