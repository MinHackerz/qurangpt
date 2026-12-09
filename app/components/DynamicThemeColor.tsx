'use client';

import { useEffect } from 'react';
import { useTheme } from '../contexts/ThemeContext';

/** Keeps the browser UI color (theme-color meta) in sync with the applied theme. */
export default function DynamicThemeColor() {
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    const color = resolvedTheme === 'dark' ? '#030712' : '#f9fafb';
    const metas = document.querySelectorAll('meta[name="theme-color"]');
    if (metas.length === 0) {
      const meta = document.createElement('meta');
      meta.name = 'theme-color';
      meta.content = color;
      document.head.appendChild(meta);
      return;
    }
    metas.forEach((meta) => {
      meta.setAttribute('content', color);
      meta.removeAttribute('media');
    });
  }, [resolvedTheme]);

  return null;
}
