'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { useState, useEffect } from 'react';
import { useTheme } from '../contexts/ThemeContext';
import { BrandMark } from './VerticalActionBar';

/** Mobile-only top bar with a full-screen navigation menu. */
export default function MinimalHeader() {
  const [showMenu, setShowMenu] = useState(false);
  const [activeButton, setActiveButton] = useState<string>('ask-quran');
  const { theme, setTheme } = useTheme();

  // Track the active view so the menu highlights it
  useEffect(() => {
    const onShowComponent = (e: any) => {
      const component = e?.detail?.component as string;
      if (component) {
        setActiveButton(component);
        setShowMenu(false);
      }
    };
    const onResetToDefault = () => {
      setActiveButton('ask-quran');
      setShowMenu(false);
    };

    window.addEventListener('qgpt:show-component', onShowComponent as EventListener);
    window.addEventListener('qgpt:reset-to-default', onResetToDefault as EventListener);
    return () => {
      window.removeEventListener('qgpt:show-component', onShowComponent as EventListener);
      window.removeEventListener('qgpt:reset-to-default', onResetToDefault as EventListener);
    };
  }, []);

  // Lock page scroll while the menu is open; close on Escape
  useEffect(() => {
    if (!showMenu) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setShowMenu(false);
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [showMenu]);

  const navItems = [
    { id: 'ask-quran', label: 'Ask Quran', action: () => window.dispatchEvent(new CustomEvent('qgpt:reset-to-default')) },
    { id: 'read-quran', label: 'Read Quran', action: () => window.dispatchEvent(new CustomEvent('qgpt:show-component', { detail: { component: 'read-quran' } })) },
  ];

  const themeOptions: Array<{ id: 'light' | 'dark' | 'system'; label: string }> = [
    { id: 'light', label: 'Light' },
    { id: 'dark', label: 'Dark' },
    { id: 'system', label: 'System' },
  ];

  return (
    <header className={`sm:hidden fixed top-0 left-0 right-0 ${showMenu ? 'z-[70]' : 'z-40'}`}>
      <div className="flex items-center justify-between h-14 px-4 bg-gray-50/85 dark:bg-gray-950/85 backdrop-blur-xl border-b border-gray-200/70 dark:border-gray-800/70">
        <button
          onClick={() => window.dispatchEvent(new CustomEvent('qgpt:reset-to-default'))}
          className="flex items-center gap-2.5 rounded-lg focus-ring"
          aria-label="QuranGPT home"
        >
          <BrandMark size={28} />
          <span className="text-[17px] font-semibold tracking-tight text-gray-900 dark:text-white">QuranGPT</span>
        </button>

        <button
          onClick={() => setShowMenu((v) => !v)}
          className="flex items-center justify-center w-10 h-10 -mr-2 rounded-lg text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800/70 transition-colors focus-ring"
          aria-label={showMenu ? 'Close menu' : 'Open menu'}
          aria-expanded={showMenu}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            {showMenu ? <path d="M6 18L18 6M6 6l12 12" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
        </button>
      </div>

      <AnimatePresence>
        {showMenu && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-x-0 top-14 bottom-0 z-30 bg-gray-50 dark:bg-gray-950 px-6 pt-8 pb-10 overflow-y-auto flex flex-col"
          >
            <nav aria-label="Primary" className="flex flex-col gap-1">
              {navItems.map((item) => {
                const isActive = activeButton === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      item.action();
                      setShowMenu(false);
                    }}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex items-center justify-between py-3 text-2xl tracking-tight text-left transition-colors ${isActive
                      ? 'text-gray-900 dark:text-white font-medium'
                      : 'text-gray-500 dark:text-gray-400 font-normal'
                      }`}
                  >
                    {item.label}
                    {isActive && <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />}
                  </button>
                );
              })}
            </nav>

            <div className="mt-auto pt-8 border-t border-gray-200 dark:border-gray-800">
              <p className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-3">Appearance</p>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-gray-100 dark:bg-gray-900">
                {themeOptions.map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => setTheme(opt.id)}
                    aria-pressed={theme === opt.id}
                    className={`h-9 rounded-lg text-sm transition-colors ${theme === opt.id
                      ? 'bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-medium shadow-sm'
                      : 'text-gray-500 dark:text-gray-400'
                      }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
