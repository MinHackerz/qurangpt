'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeftIcon, ChevronRightIcon, PlayIcon, PauseIcon, BookOpenIcon, LanguageIcon, MagnifyingGlassIcon, XMarkIcon, SpeakerWaveIcon, StopIcon, AdjustmentsHorizontalIcon } from '@heroicons/react/24/outline';
import { fetchTafsir, formatTafsirContent, TafsirData } from '../utils/tafsirUtils';

interface Ayah {
  number: number;
  text: string;
  translation: string;
  transliteration?: string;
  audio?: string;
  juz?: number;
  page?: number;
  hizbQuarter?: number;
  ruku?: number;
  manzil?: number;
  sajda?: boolean;
}

interface Surah {
  number: number;
  name: string;
  englishName: string;
  englishNameTranslation: string;
  revelationType: string;
  numberOfAyahs: number;
  ayahs: Ayah[];
}

interface Edition {
  identifier: string;
  language: string;
  name: string;
  englishName: string;
  format: string;
  type: string;
  direction: string;
}

interface AudioState {
  isPlaying: boolean;
  currentAyah: number | null;
  audioElement: HTMLAudioElement | null;
  isLoading: boolean;
  error: string | null;
  duration: number;
  currentTime: number;
}

// ---------------------------------------------------------------------------
// Reading preferences
// Defaults follow readability research: ~19px body text, 1.7 line-height,
// 60–70 character measure, ~2.2 line-height for vocalised Arabic so marks
// above and below the line never collide.
// ---------------------------------------------------------------------------
type ReaderTheme = 'default' | 'paper';

interface ReaderSettings {
  arabicSize: number;      // index into ARABIC_SIZES
  translationSize: number; // index into TRANSLATION_SIZES
  showTranslation: boolean;
  theme: ReaderTheme;
}

const ARABIC_SIZES = [26, 30, 34, 40, 46];
const TRANSLATION_SIZES = [16, 17, 19, 21, 23];
const DEFAULT_SETTINGS: ReaderSettings = { arabicSize: 2, translationSize: 2, showTranslation: true, theme: 'default' };
const SETTINGS_KEY = 'qgpt-reader-settings';
const LAST_READ_KEY = 'qgpt-reader-last';

interface LastRead { surah: number; ayah: number; englishName: string; numberOfAyahs: number }

function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const toArabicDigits = (n: number) => String(n).replace(/\d/g, (d) => ARABIC_DIGITS[Number(d)]);

// The API prefixes ayah 1 of most surahs with the Basmala; we show it once as a header instead.
// Compared on the bare letters, so the order of diacritic marks in the source text doesn't matter.
const BASMALA_SKELETON = 'بسم الله الرحمن الرحيم';
const toSkeleton = (word: string) =>
  word.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, '').replace(/ٱ/g, 'ا');
const stripBasmala = (text: string) => {
  const words = text.trim().split(/\s+/);
  if (words.length > 4 && words.slice(0, 4).map(toSkeleton).join(' ') === BASMALA_SKELETON) {
    return words.slice(4).join(' ');
  }
  return text;
};

interface ReadQuranProps {
  /** Classes for the reader header's sticky offset; must clear any fixed header above it. */
  stickyTopClass?: string;
}

export default function ReadQuran({ stickyTopClass = 'top-14 sm:top-0' }: ReadQuranProps = {}) {
  const searchParams = useSearchParams();
  const [settings, setSettings] = useState<ReaderSettings>(DEFAULT_SETTINGS);
  const [showSettings, setShowSettings] = useState(false);
  const [lastRead, setLastRead] = useState<LastRead | null>(null);
  const [currentVisibleAyah, setCurrentVisibleAyah] = useState(1);
  const [loadingTafsirAyah, setLoadingTafsirAyah] = useState<number | null>(null);
  const fetchIdRef = useRef(0);

  useEffect(() => {
    setSettings(readJSON(SETTINGS_KEY, DEFAULT_SETTINGS));
    try {
      const raw = localStorage.getItem(LAST_READ_KEY);
      if (raw) setLastRead(JSON.parse(raw));
    } catch {
      // ignore storage errors
    }
  }, []);

  const updateSettings = useCallback((patch: Partial<ReaderSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);
  const [surahs, setSurahs] = useState<Surah[]>([]);
  const [selectedSurah, setSelectedSurah] = useState<Surah | null>(null);
  const [ayahs, setAyahs] = useState<Ayah[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showSurahList, setShowSurahList] = useState(true);
  const [selectedTranslation, setSelectedTranslation] = useState('en.asad');
  const [selectedReciter, setSelectedReciter] = useState('ar.alafasy');
  const [availableTranslations, setAvailableTranslations] = useState<Edition[]>([]);
  const [availableReciters, setAvailableReciters] = useState<Edition[]>([]);
  const [audioState, setAudioState] = useState<AudioState>({
    isPlaying: false,
    currentAyah: null,
    audioElement: null,
    isLoading: false,
    error: null,
    duration: 0,
    currentTime: 0
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [showTranslationDropdown, setShowTranslationDropdown] = useState(false);

  // Continuous audio playback mode (plays all ayahs in sequence)
  const [continuousAudio, setContinuousAudio] = useState(false);
  const continuousAudioRef = useRef(false);
  // Show all transliterations at once
  const [showAllTransliterations, setShowAllTransliterations] = useState(false);

  // State for toggling transliteration per ayah
  const [visibleTransliterations, setVisibleTransliterations] = useState<Set<number>>(new Set());

  const toggleTransliteration = (ayahNumber: number) => {
    setVisibleTransliterations(prev => {
      const next = new Set(prev);
      if (next.has(ayahNumber)) {
        next.delete(ayahNumber);
      } else {
        next.add(ayahNumber);
      }
      return next;
    });
  };

  // Toggle all transliterations on/off
  const toggleAllTransliterations = useCallback(() => {
    setShowAllTransliterations(prev => {
      const next = !prev;
      if (next && ayahs.length > 0) {
        setVisibleTransliterations(new Set(ayahs.map(a => a.number)));
      } else {
        setVisibleTransliterations(new Set());
      }
      return next;
    });
  }, [ayahs]);

  // Track sidebar width for centering floating bar in tab context
  const [sidebarWidth, setSidebarWidth] = useState(0);
  useEffect(() => {
    const onSidebar = (e: any) => {
      if (e?.detail?.width !== undefined) {
        setSidebarWidth(e.detail.width);
      }
    };
    // Request current width on mount
    window.dispatchEvent(new CustomEvent('qgpt:request-sidebar-width'));
    window.addEventListener('qgpt:sidebar', onSidebar as EventListener);
    return () => window.removeEventListener('qgpt:sidebar', onSidebar as EventListener);
  }, []);

  // Tafsir state
  const [tafsirData, setTafsirData] = useState<TafsirData | null>(null);
  const [isLoadingTafsir, setIsLoadingTafsir] = useState(false);
  const [selectedTafsirAuthor, setSelectedTafsirAuthor] = useState<string>('');
  const [showTafsirPopup, setShowTafsirPopup] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const translationDropdownRef = useRef<HTMLDivElement>(null);
  const isMountedRef = useRef(true);

  // Fetch available editions (translations and reciters)
  useEffect(() => {
    const fetchEditions = async () => {
      try {
        const textResponse = await fetch('https://api.alquran.cloud/v1/edition?format=text&language=en&type=translation');
        if (textResponse.ok) {
          const textData = await textResponse.json();
          setAvailableTranslations(textData.data || []);
        }

        const audioResponse = await fetch('https://api.alquran.cloud/v1/edition?format=audio&language=ar');
        if (audioResponse.ok) {
          const audioData = await audioResponse.json();
          setAvailableReciters(audioData.data || []);
        }
      } catch (error) {
        console.error('Error fetching editions:', error);
      }
    };

    fetchEditions();
  }, []);

  // Fetch surahs list
  useEffect(() => {
    const fetchSurahs = async () => {
      try {
        const response = await fetch('https://api.alquran.cloud/v1/surah');
        if (response.ok) {
          const data = await response.json();
          setSurahs(data.data || []);
        }
      } catch (error) {
        console.error('Error fetching surahs:', error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchSurahs();
  }, []);

  // Fetch ayahs for selected surah
  const fetchAyahs = useCallback(async (surahNumber: number) => {
    const fetchId = ++fetchIdRef.current;
    setIsLoading(true);
    setAyahs([]);
    try {
      // Fetch Arabic, Translation and Transliteration in parallel
      const [arabicResponse, translationResponse, transliterationResponse] = await Promise.all([
        fetch(`https://api.alquran.cloud/v1/surah/${surahNumber}/quran-uthmani`),
        fetch(`https://api.alquran.cloud/v1/surah/${surahNumber}/${selectedTranslation}`),
        fetch(`https://api.alquran.cloud/v1/surah/${surahNumber}/en.transliteration`)
      ]);

      const arabicData = await arabicResponse.json();
      const translationData = await translationResponse.json();
      const transliterationData = await transliterationResponse.json();

      if (fetchId !== fetchIdRef.current) return; // a newer request superseded this one

      if (arabicData.data && translationData.data) {
        const combinedAyahs: Ayah[] = arabicData.data.ayahs.map((arabicAyah: any, index: number) => ({
          number: arabicAyah.numberInSurah,
          text: arabicAyah.numberInSurah === 1 && surahNumber !== 1 && surahNumber !== 9
            ? stripBasmala(arabicAyah.text)
            : arabicAyah.text,
          translation: translationData.data.ayahs[index]?.text || '',
          transliteration: transliterationData.data?.ayahs[index]?.text || '',
          juz: arabicAyah.juz,
          page: arabicAyah.page,
          hizbQuarter: arabicAyah.hizbQuarter,
          ruku: arabicAyah.ruku,
          manzil: arabicAyah.manzil,
          sajda: arabicAyah.sajda
        }));

        setAyahs(combinedAyahs);
      }
    } catch (error) {
      console.error('Error fetching ayahs:', error);
    } finally {
      if (fetchId === fetchIdRef.current) setIsLoading(false);
    }
  }, [selectedTranslation]);

  // Refetch ayahs when translation changes
  useEffect(() => {
    if (selectedSurah) {
      fetchAyahs(selectedSurah.number);
    }
  }, [selectedTranslation, fetchAyahs, selectedSurah]);

  // Handle URL params for Deep Linking
  const [pendingScrollAyah, setPendingScrollAyah] = useState<number | null>(null);

  useEffect(() => {
    if (surahs.length > 0 && searchParams) {
      const surahParam = searchParams.get('surah');
      const ayahParam = searchParams.get('ayah');

      if (surahParam) {
        const surahNum = parseInt(surahParam);
        const targetSurah = surahs.find(s => s.number === surahNum);

        // Only select if it matches and is different from current to avoid loops
        if (targetSurah && (!selectedSurah || selectedSurah.number !== surahNum)) {
          setSelectedSurah(targetSurah);
          setShowSurahList(false);

          if (ayahParam) {
            setPendingScrollAyah(parseInt(ayahParam));
          }
        }
      }
    }
  }, [surahs, searchParams]); // Intentionally omitting dependencies that might cause loops

  // Scroll to pending ayah when ayahs are loaded
  useEffect(() => {
    if (pendingScrollAyah && ayahs.length > 0) {
      // Small timeout to ensure DOM is ready
      setTimeout(() => {
        const element = document.getElementById(`ayah-${pendingScrollAyah}`);
        if (element) {
          element.scrollIntoView({ behavior: 'smooth', block: 'center' });
          // Highlight the ayah temporarily
          element.classList.add('bg-amber-50', 'dark:bg-amber-900/20');
          setTimeout(() => {
            element.classList.remove('bg-amber-50', 'dark:bg-amber-900/20');
          }, 2000);
          setPendingScrollAyah(null);
        }
      }, 500);
    }
  }, [ayahs, pendingScrollAyah]);

  // Fetch tafsir for current ayah
  const fetchTafsirForAyah = useCallback(async (surahNumber: number, ayahNumber: number) => {
    setIsLoadingTafsir(true);
    setLoadingTafsirAyah(ayahNumber);
    setTafsirData(null);
    setSelectedTafsirAuthor('');

    try {
      const tafsir = await fetchTafsir(surahNumber, ayahNumber);
      if (tafsir && tafsir.tafsirs && tafsir.tafsirs.length > 0) {
        setTafsirData(tafsir);
        setSelectedTafsirAuthor(tafsir.tafsirs[0].author);
        setShowTafsirPopup(true);
      }
    } catch (error) {
      console.error('Error fetching tafsir:', error);
    } finally {
      setIsLoadingTafsir(false);
      setLoadingTafsirAyah(null);
    }
  }, []);

  // Helper function to stop audio immediately
  const stopCurrentAudio = useCallback(() => {
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
        audioRef.current.src = '';
      } catch (error) {
        console.log('Error stopping audio:', error);
      }
    }
    setContinuousAudio(false);
    continuousAudioRef.current = false;
    setAudioState(prev => ({
      ...prev,
      isPlaying: false,
      currentAyah: null,
      currentTime: 0,
      isLoading: false
    }));
  }, []);

  const handleSurahSelect = (surah: Surah) => {
    stopCurrentAudio();
    setShowAllTransliterations(false);
    setVisibleTransliterations(new Set());
    setSelectedSurah(surah);
    setShowSurahList(false);
  };

  const goToNextSurah = () => {
    if (!selectedSurah) return;
    const currentIndex = surahs.findIndex((s) => s.number === selectedSurah.number);
    const nextSurah = currentIndex >= 0 ? surahs[currentIndex + 1] : null;
    if (!nextSurah) return;

    stopCurrentAudio();
    setShowAllTransliterations(false);
    setVisibleTransliterations(new Set());
    setSelectedSurah(nextSurah);
    setShowSurahList(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goToPreviousSurah = () => {
    if (!selectedSurah) return;
    const currentIndex = surahs.findIndex((s) => s.number === selectedSurah.number);
    const prevSurah = currentIndex > 0 ? surahs[currentIndex - 1] : null;
    if (!prevSurah) return;

    stopCurrentAudio();
    setShowAllTransliterations(false);
    setVisibleTransliterations(new Set());
    setSelectedSurah(prevSurah);
    setShowSurahList(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (translationDropdownRef.current && !translationDropdownRef.current.contains(event.target as Node)) {
        setShowTranslationDropdown(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      isMountedRef.current = false;
      stopCurrentAudio();
    };
  }, []);

  // Scroll to a specific ayah smoothly
  const scrollToAyah = useCallback((ayahNumber: number) => {
    const element = document.getElementById(`ayah-${ayahNumber}`);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, []);

  // Surah ayah counts for global number calculation
  const surahAyahCounts = useMemo(() => [
    7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135, 112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88, 75, 85, 54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13, 14, 11, 11, 18, 12, 12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42, 29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6
  ], []);

  // Audio playback functionality (supports continuous mode)
  const playAyahAudio = useCallback(async (ayahNumber: number, isContinuous?: boolean) => {
    // If clicking the same ayah that's playing, toggle pause (only in manual mode)
    if (!isContinuous && audioState.isPlaying && audioState.currentAyah === ayahNumber) {
      if (audioRef.current) {
        audioRef.current.pause();
        setAudioState(prev => ({ ...prev, isPlaying: false, currentAyah: null }));
      }
      return;
    }

    if (!isMountedRef.current) return;

    setAudioState(prev => ({ ...prev, isLoading: true, error: null }));

    try {
      let baseGlobalAyah = 0;
      for (let i = 0; i < (selectedSurah?.number || 1) - 1; i++) {
        baseGlobalAyah += surahAyahCounts[i];
      }
      const globalAyahNumber = baseGlobalAyah + ayahNumber;

      const audioUrl = `https://api.alquran.cloud/v1/ayah/${globalAyahNumber}/${selectedReciter}`;
      const response = await fetch(audioUrl);

      if (response.ok) {
        const data = await response.json();
        if (data.data && data.data.audio) {
          if (audioRef.current) {
            audioRef.current.pause();
          }

          const audio = new Audio(data.data.audio);
          audioRef.current = audio;

          audio.oncanplay = () => setAudioState(prev => ({ ...prev, isLoading: false }));
          audio.onplay = () => {
            setAudioState(prev => ({ ...prev, isPlaying: true, currentAyah: ayahNumber }));
            // Auto-scroll to this ayah
            scrollToAyah(ayahNumber);
          };
          audio.onpause = () => {
            // Only clear if not in continuous mode, or if the pause wasn't from switching tracks
            if (!continuousAudioRef.current) {
              setAudioState(prev => ({ ...prev, isPlaying: false, currentAyah: null }));
            }
          };
          audio.onended = () => {
            // If continuous mode is on, play next ayah
            if (continuousAudioRef.current && selectedSurah) {
              const maxAyah = selectedSurah.numberOfAyahs;
              if (ayahNumber < maxAyah) {
                // Play next ayah
                playAyahAudio(ayahNumber + 1, true);
              } else {
                // Surah finished
                setContinuousAudio(false);
                continuousAudioRef.current = false;
                setAudioState(prev => ({ ...prev, isPlaying: false, currentAyah: null }));
              }
            } else {
              setAudioState(prev => ({ ...prev, isPlaying: false, currentAyah: null }));
            }
          };

          await audio.play();
        }
      }
    } catch (error) {
      setAudioState(prev => ({ ...prev, isLoading: false, error: 'Failed to load audio' }));
    }
  }, [audioState.isPlaying, audioState.currentAyah, selectedSurah, selectedReciter, surahAyahCounts, scrollToAyah]);

  // Toggle continuous audio mode
  const toggleContinuousAudio = useCallback(() => {
    if (continuousAudio) {
      // Stop continuous playback
      stopCurrentAudio();
    } else {
      // Start from ayah 1 (or current ayah)
      setContinuousAudio(true);
      continuousAudioRef.current = true;
      const startAyah = audioState.currentAyah || 1;
      playAyahAudio(startAyah, true);
    }
  }, [continuousAudio, audioState.currentAyah, playAyahAudio, stopCurrentAudio]);

  // Track the ayah at the top of the viewport for progress + "continue reading"
  useEffect(() => {
    if (showSurahList || ayahs.length === 0 || !selectedSurah) return;
    // Entries only report changes, so keep the full set of ayahs inside the reading band.
    const inBand = new Set<number>();
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          const n = Number((e.target as HTMLElement).dataset.ayah);
          if (e.isIntersecting) inBand.add(n);
          else inBand.delete(n);
        });
        if (inBand.size) setCurrentVisibleAyah(Math.min(...Array.from(inBand)));
      },
      { rootMargin: '-20% 0px -60% 0px' }
    );
    // The reader mounts after the surah list's exit animation, so wait for its ayahs to exist.
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const attach = () => {
      const nodes = document.querySelectorAll('[data-ayah]');
      if (nodes.length === 0 && attempts++ < 30) {
        timer = setTimeout(attach, 100);
        return;
      }
      nodes.forEach((el) => observer.observe(el));
    };
    attach();
    return () => {
      if (timer) clearTimeout(timer);
      observer.disconnect();
    };
  }, [ayahs, showSurahList, selectedSurah]);

  useEffect(() => {
    if (!selectedSurah || showSurahList || ayahs.length === 0) return;
    const entry: LastRead = {
      surah: selectedSurah.number,
      ayah: currentVisibleAyah,
      englishName: selectedSurah.englishName,
      numberOfAyahs: selectedSurah.numberOfAyahs,
    };
    const t = setTimeout(() => {
      setLastRead(entry);
      try { localStorage.setItem(LAST_READ_KEY, JSON.stringify(entry)); } catch { /* ignore */ }
    }, 600);
    return () => clearTimeout(t);
  }, [currentVisibleAyah, selectedSurah, showSurahList, ayahs.length]);

  const resumeReading = () => {
    if (!lastRead) return;
    const target = surahs.find((x) => x.number === lastRead.surah);
    if (!target) return;
    handleSurahSelect(target);
    if (lastRead.ayah > 1) setPendingScrollAyah(lastRead.ayah);
  };

  const filteredSurahs = surahs.filter(surah => {
    const q = searchQuery.trim().toLowerCase();
    return q === '' ||
      String(surah.number) === q ||
      surah.name.toLowerCase().includes(q) ||
      surah.englishName.toLowerCase().includes(q) ||
      surah.englishNameTranslation.toLowerCase().includes(q);
  });

  const arabicPx = ARABIC_SIZES[settings.arabicSize];
  const translationPx = TRANSLATION_SIZES[settings.translationSize];
  const isPaper = settings.theme === 'paper';
  const progress = selectedSurah ? Math.round((currentVisibleAyah / selectedSurah.numberOfAyahs) * 100) : 0;
  const currentTranslationName = availableTranslations.find(t => t.identifier === selectedTranslation)?.englishName || 'Muhammad Asad';

  // Paper: a warm, low-glare page for long reading sessions (light mode only)
  const surface = isPaper ? 'bg-[#F8F3E8] dark:bg-gray-950' : 'bg-gray-50 dark:bg-gray-950';
  const arabicColor = isPaper ? 'text-[#2B2118] dark:text-gray-100' : 'text-gray-900 dark:text-gray-100';
  const translationColor = isPaper ? 'text-[#4A3F35] dark:text-gray-300' : 'text-gray-700 dark:text-gray-300';
  const hairline = isPaper ? 'border-[#E8DDC7] dark:border-gray-800' : 'border-gray-200 dark:border-gray-800';

  if (isLoading && surahs.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="w-6 h-6 rounded-full border-2 border-gray-300 dark:border-gray-700 border-t-amber-500 animate-spin mx-auto mb-3" />
          <p className="text-sm text-gray-500 dark:text-gray-400">Loading the Quran…</p>
        </div>
      </div>
    );
  }

  const iconBtn = 'flex items-center justify-center w-9 h-9 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-black/5 dark:text-gray-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors focus-ring';

  return (
    <div className={`min-h-screen transition-colors duration-300 ${showSurahList ? '' : surface}`}>
      <AnimatePresence mode="wait">
        {showSurahList ? (
          <motion.div
            key="surah-list"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="max-w-5xl mx-auto px-5 sm:px-8 py-10 sm:py-14"
          >
            <header className="mb-8">
              <h1 className="text-3xl sm:text-4xl font-serif tracking-tight text-gray-900 dark:text-gray-50">The Holy Quran</h1>
              <p className="mt-2 text-gray-500 dark:text-gray-400">114 surahs · Arabic text with translation, recitation and tafsir</p>

              <div className="mt-6 flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1 max-w-md">
                  <MagnifyingGlassIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-gray-400 pointer-events-none" />
                  <input
                    type="search"
                    placeholder="Search by name or number"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    aria-label="Search surahs"
                    className="w-full h-11 pl-10 pr-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-[15px] text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:border-amber-400/70 dark:focus:border-amber-500/40 focus:shadow-[0_0_0_4px_rgba(245,158,11,0.08)] transition"
                  />
                </div>

                {lastRead && !searchQuery && (
                  <button
                    onClick={resumeReading}
                    className="group flex items-center gap-3 h-11 pl-3 pr-4 rounded-xl border border-amber-200 dark:border-amber-500/20 bg-amber-50 dark:bg-amber-500/10 text-left hover:bg-amber-100 dark:hover:bg-amber-500/15 transition-colors focus-ring"
                  >
                    <BookOpenIcon className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0" />
                    <span className="text-sm">
                      <span className="text-gray-500 dark:text-gray-400">Continue · </span>
                      <span className="font-medium text-gray-900 dark:text-white">{lastRead.englishName} {lastRead.surah}:{lastRead.ayah}</span>
                    </span>
                    <ChevronRightIcon className="w-4 h-4 text-gray-400 group-hover:translate-x-0.5 transition-transform" />
                  </button>
                )}
              </div>
            </header>

            {filteredSurahs.length === 0 ? (
              <p className="py-16 text-center text-gray-500 dark:text-gray-400">No surah matches “{searchQuery}”.</p>
            ) : (
              <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {filteredSurahs.map((surah) => (
                  <li key={surah.number}>
                    <button
                      onClick={() => handleSurahSelect(surah)}
                      className="group w-full flex items-center gap-4 p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900/50 text-left hover:border-amber-300 dark:hover:border-amber-500/30 hover:shadow-sm transition-all focus-ring"
                    >
                      <span className="flex-shrink-0 w-10 h-10 flex items-center justify-center rotate-45 rounded-md bg-gray-100 dark:bg-gray-800 group-hover:bg-amber-50 dark:group-hover:bg-amber-500/10 transition-colors">
                        <span className="-rotate-45 text-sm font-medium tabular-nums text-gray-600 dark:text-gray-300 group-hover:text-amber-700 dark:group-hover:text-amber-300">{surah.number}</span>
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block font-medium text-gray-900 dark:text-gray-100 truncate">{surah.englishName}</span>
                        <span className="block text-xs text-gray-500 dark:text-gray-400 truncate">
                          {surah.englishNameTranslation} · {surah.numberOfAyahs} ayahs
                        </span>
                      </span>
                      <span className="flex-shrink-0 text-xl text-gray-700 dark:text-gray-300" style={{ fontFamily: "'Amiri Quran', 'Amiri', serif" }} lang="ar">
                        {surah.name.replace(/^سُورَةُ\s*/, '')}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </motion.div>
        ) : (
          <motion.div
            key="ayah-reader"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="pb-32"
          >
            {/* Sticky header with reading progress */}
            <div className={`sticky ${stickyTopClass} z-30 ${surface} bg-opacity-90 backdrop-blur-md border-b ${hairline}`}>
              <div className="max-w-3xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
                <button
                  onClick={() => {
                    stopCurrentAudio();
                    setShowSurahList(true);
                    setSearchQuery('');
                    setShowSettings(false);
                  }}
                  className={`${iconBtn} -ml-2`}
                  aria-label="All surahs"
                  title="All surahs"
                >
                  <ChevronLeftIcon className="w-5 h-5" />
                </button>

                <div className="min-w-0 text-center">
                  <div className="flex items-baseline justify-center gap-2 min-w-0">
                    <span className="text-sm font-medium text-gray-900 dark:text-white truncate">
                      {selectedSurah?.number}. {selectedSurah?.englishName}
                    </span>
                    {selectedSurah && (
                      <span className="text-base leading-none text-gray-600 dark:text-gray-300" style={{ fontFamily: "'Amiri Quran', 'Amiri', serif" }} lang="ar">
                        {selectedSurah.name.replace(/^سُورَةُ\s*/, '')}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">
                    Ayah {currentVisibleAyah} of {selectedSurah?.numberOfAyahs}
                  </div>
                </div>

                <div className="relative">
                  <button
                    onClick={() => setShowSettings((v) => !v)}
                    className={`${iconBtn} -mr-2 ${showSettings ? 'bg-black/5 dark:bg-white/10 text-gray-900 dark:text-white' : ''}`}
                    aria-label="Reading settings"
                    aria-expanded={showSettings}
                    title="Reading settings"
                  >
                    <AdjustmentsHorizontalIcon className="w-5 h-5" />
                  </button>

                  <AnimatePresence>
                    {showSettings && (
                      <motion.div
                        ref={translationDropdownRef}
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.12 }}
                        className="absolute right-0 top-full mt-2 w-[300px] max-w-[calc(100vw-2rem)] p-4 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xl shadow-gray-900/10 dark:shadow-black/40 space-y-5"
                      >
                        <SettingStepper
                          label="Arabic size"
                          value={settings.arabicSize}
                          max={ARABIC_SIZES.length - 1}
                          onChange={(v) => updateSettings({ arabicSize: v })}
                          preview={<span style={{ fontFamily: "'Amiri Quran', 'Amiri', serif" }} lang="ar">ب</span>}
                        />
                        <SettingStepper
                          label="Translation size"
                          value={settings.translationSize}
                          max={TRANSLATION_SIZES.length - 1}
                          onChange={(v) => updateSettings({ translationSize: v })}
                          preview={<span>A</span>}
                        />

                        <div>
                          <div className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-2">Page</div>
                          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-gray-100 dark:bg-gray-800">
                            {(['default', 'paper'] as ReaderTheme[]).map((t) => (
                              <button
                                key={t}
                                onClick={() => updateSettings({ theme: t })}
                                aria-pressed={settings.theme === t}
                                className={`h-8 rounded-lg text-sm transition-colors ${settings.theme === t ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white font-medium shadow-sm' : 'text-gray-500 dark:text-gray-400'}`}
                              >
                                {t === 'default' ? 'Standard' : 'Paper'}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <ToggleRow label="Show translation" checked={settings.showTranslation} onChange={(v) => updateSettings({ showTranslation: v })} />
                          <ToggleRow label="Show transliteration" checked={showAllTransliterations} onChange={() => toggleAllTransliterations()} />
                        </div>

                        <div>
                          <label htmlFor="reader-translation" className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-2">Translation</label>
                          <select
                            id="reader-translation"
                            value={selectedTranslation}
                            onChange={(e) => setSelectedTranslation(e.target.value)}
                            className="w-full h-9 px-2.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm text-gray-900 dark:text-gray-100 focus:outline-none focus:border-amber-400"
                          >
                            {availableTranslations.length === 0 && <option value={selectedTranslation}>{currentTranslationName}</option>}
                            {availableTranslations.map((t) => (
                              <option key={t.identifier} value={t.identifier}>{t.englishName}</option>
                            ))}
                          </select>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
              <div className="h-0.5 bg-transparent">
                <div className="h-full bg-amber-500/80 transition-[width] duration-300" style={{ width: `${progress}%` }} />
              </div>
            </div>

            <div className="max-w-3xl mx-auto px-5 sm:px-6">
              {/* Surah title */}
              <header className="pt-10 sm:pt-14 pb-8 text-center">
                <div className={arabicColor} style={{ fontFamily: "'Amiri Quran', 'Amiri', serif", fontSize: arabicPx * 1.15, lineHeight: 1.6 }} lang="ar" dir="rtl">
                  {selectedSurah?.name}
                </div>
                <h2 className="mt-2 text-xl font-serif text-gray-900 dark:text-white">{selectedSurah?.englishName}</h2>
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                  {selectedSurah?.englishNameTranslation} · {selectedSurah?.revelationType === 'Meccan' ? 'Makki' : 'Madani'} · {selectedSurah?.numberOfAyahs} ayahs
                </p>

                {selectedSurah?.number !== 1 && selectedSurah?.number !== 9 && (
                  <div
                    className={`mt-10 ${arabicColor}`}
                    style={{ fontFamily: "'Amiri Quran', 'Amiri', serif", fontSize: arabicPx, lineHeight: 2 }}
                    lang="ar"
                    dir="rtl"
                  >
                    بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ
                  </div>
                )}
              </header>

              {/* Ayahs */}
              <div className={`divide-y ${isPaper ? 'divide-[#E8DDC7]' : 'divide-gray-200/70'} dark:divide-gray-800/70`}>
                {ayahs.length > 0 ? (
                  ayahs.map((ayah) => {
                    const isPlayingThis = audioState.isPlaying && audioState.currentAyah === ayah.number;
                    const isActive = audioState.currentAyah === ayah.number;
                    const showTranslit = !!ayah.transliteration && visibleTransliterations.has(ayah.number);
                    return (
                      <article
                        key={ayah.number}
                        id={`ayah-${ayah.number}`}
                        data-ayah={ayah.number}
                        className={`group relative scroll-mt-32 py-8 sm:py-10 transition-colors duration-500 ${isActive ? 'bg-amber-500/[0.06] -mx-5 px-5 sm:-mx-6 sm:px-6 rounded-xl' : ''}`}
                      >
                        {/* Arabic */}
                        <p
                          className={arabicColor}
                          dir="rtl"
                          lang="ar"
                          style={{
                            fontFamily: "'Amiri Quran', 'Amiri', 'Scheherazade New', serif",
                            fontSize: arabicPx,
                            lineHeight: 2.2,
                            textAlign: 'right',
                            wordSpacing: '0.05em',
                          }}
                        >
                          {ayah.text}
                          <span className="ayah-end-marker text-amber-700/80 dark:text-amber-400/80" aria-label={`Ayah ${ayah.number}`}>
                            {'۝' + toArabicDigits(ayah.number)}
                          </span>
                        </p>

                        {showTranslit && (
                          <p className="mt-4 text-[15px] leading-relaxed italic text-gray-500 dark:text-gray-400 max-w-[65ch]">
                            {ayah.transliteration}
                          </p>
                        )}

                        {settings.showTranslation && (
                          <p
                            className={`mt-5 max-w-[65ch] font-serif ${translationColor}`}
                            style={{ fontSize: translationPx, lineHeight: 1.7 }}
                          >
                            <span className="mr-2 text-xs font-sans font-medium tabular-nums text-gray-400 dark:text-gray-500 align-[0.15em]">
                              {selectedSurah?.number}:{ayah.number}
                            </span>
                            {ayah.translation}
                          </p>
                        )}

                        {/* Actions: always visible on touch, revealed on hover/focus on desktop */}
                        <div className="mt-4 flex items-center gap-1 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity">
                          <AyahAction
                            onClick={() => playAyahAudio(ayah.number)}
                            active={isPlayingThis}
                            label={isPlayingThis ? 'Pause' : 'Listen'}
                            icon={isPlayingThis ? <PauseIcon className="w-4 h-4" /> : <PlayIcon className="w-4 h-4" />}
                          />
                          {ayah.transliteration && (
                            <AyahAction
                              onClick={() => toggleTransliteration(ayah.number)}
                              active={showTranslit}
                              label="Transliteration"
                              icon={<LanguageIcon className="w-4 h-4" />}
                            />
                          )}
                          <AyahAction
                            onClick={() => fetchTafsirForAyah(selectedSurah?.number || 1, ayah.number)}
                            active={false}
                            label="Tafsir"
                            icon={loadingTafsirAyah === ayah.number
                              ? <span className="w-3.5 h-3.5 rounded-full border-2 border-gray-300 dark:border-gray-600 border-t-amber-500 animate-spin" />
                              : <BookOpenIcon className="w-4 h-4" />}
                          />
                        </div>
                      </article>
                    );
                  })
                ) : (
                  <div className="space-y-12 py-8 animate-pulse" aria-label="Loading ayahs">
                    {[1, 2, 3].map(i => (
                      <div key={i} className="flex flex-col gap-4">
                        <div className="h-10 bg-gray-200 dark:bg-gray-800 rounded-lg w-4/5 self-end" />
                        <div className="h-4 bg-gray-200 dark:bg-gray-800 rounded w-full" />
                        <div className="h-4 bg-gray-200 dark:bg-gray-800 rounded w-2/3" />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Surah navigation */}
              <nav className={`grid grid-cols-2 gap-3 mt-12 pt-8 border-t ${hairline}`} aria-label="Surah navigation">
                <button
                  onClick={goToPreviousSurah}
                  disabled={!selectedSurah || selectedSurah.number <= 1}
                  className="group flex flex-col items-start gap-0.5 p-4 rounded-xl border border-gray-200 dark:border-gray-800 hover:border-amber-300 dark:hover:border-amber-500/30 disabled:opacity-40 disabled:pointer-events-none transition-colors text-left focus-ring"
                >
                  <span className="flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400"><ChevronLeftIcon className="w-3.5 h-3.5" /> Previous</span>
                  <span className="text-sm font-medium text-gray-900 dark:text-white truncate max-w-full">
                    {selectedSurah && surahs.find(x => x.number === selectedSurah.number - 1)?.englishName || '—'}
                  </span>
                </button>
                <button
                  onClick={goToNextSurah}
                  disabled={!selectedSurah || selectedSurah.number >= 114}
                  className="group flex flex-col items-end gap-0.5 p-4 rounded-xl border border-gray-200 dark:border-gray-800 hover:border-amber-300 dark:hover:border-amber-500/30 disabled:opacity-40 disabled:pointer-events-none transition-colors text-right focus-ring"
                >
                  <span className="flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">Next <ChevronRightIcon className="w-3.5 h-3.5" /></span>
                  <span className="text-sm font-medium text-gray-900 dark:text-white truncate max-w-full">
                    {selectedSurah && surahs.find(x => x.number === selectedSurah.number + 1)?.englishName || '—'}
                  </span>
                </button>
              </nav>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Recitation bar */}
      {!showSurahList && ayahs.length > 0 && (
        <div
          className="fixed bottom-4 sm:bottom-6 left-0 right-0 z-40 flex justify-center px-4 pointer-events-none transition-[padding] duration-300"
          style={{ paddingLeft: sidebarWidth > 0 ? sidebarWidth : undefined }}
        >
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3, duration: 0.25 }}
            className="pointer-events-auto flex items-center gap-1 p-1 rounded-2xl bg-white/90 dark:bg-gray-900/90 backdrop-blur-xl border border-gray-200 dark:border-gray-800 shadow-lg shadow-gray-900/10 dark:shadow-black/40"
          >
            <button
              onClick={toggleContinuousAudio}
              className={`flex items-center gap-2 h-10 px-4 rounded-xl text-sm font-medium transition-colors focus-ring ${continuousAudio
                ? 'bg-amber-500 text-white hover:bg-amber-600'
                : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800'
                }`}
            >
              {continuousAudio ? <StopIcon className="w-[18px] h-[18px]" /> : <SpeakerWaveIcon className="w-[18px] h-[18px]" />}
              {continuousAudio ? 'Stop recitation' : 'Play surah'}
              {continuousAudio && audioState.currentAyah && (
                <span className="tabular-nums text-white/80 text-xs">{audioState.currentAyah}/{selectedSurah?.numberOfAyahs}</span>
              )}
            </button>
            <div className="w-px h-5 bg-gray-200 dark:bg-gray-700" />
            <button
              onClick={toggleAllTransliterations}
              aria-pressed={showAllTransliterations}
              className={`flex items-center gap-2 h-10 px-3.5 rounded-xl text-sm font-medium transition-colors focus-ring ${showAllTransliterations
                ? 'bg-gray-100 text-gray-900 dark:bg-gray-800 dark:text-white'
                : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
                }`}
              title="Transliteration"
            >
              <LanguageIcon className="w-[18px] h-[18px]" />
              <span className="hidden sm:inline">Transliteration</span>
            </button>
          </motion.div>
        </div>
      )}

      {/* Tafsir sheet */}
      <AnimatePresence>
        {showTafsirPopup && tafsirData && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 bg-black/30 dark:bg-black/50 z-[70] flex items-end justify-center"
            onClick={() => setShowTafsirPopup(false)}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 300 }}
              role="dialog"
              aria-modal="true"
              aria-label="Tafsir"
              className="w-full max-w-3xl bg-white dark:bg-gray-950 max-h-[80vh] flex flex-col overflow-hidden rounded-t-2xl shadow-2xl border-t border-x border-gray-200 dark:border-gray-800"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="relative px-5 pt-5 pb-3 sm:px-8 border-b border-gray-100 dark:border-gray-800 flex-shrink-0">
                <div className="absolute top-2 left-1/2 -translate-x-1/2 w-10 h-1 bg-gray-300 dark:bg-gray-700 rounded-full" />
                <button
                  onClick={() => setShowTafsirPopup(false)}
                  className="absolute top-4 right-4 sm:right-6 w-9 h-9 flex items-center justify-center rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-white dark:hover:bg-gray-800 transition-colors focus-ring"
                  aria-label="Close tafsir"
                >
                  <XMarkIcon className="w-5 h-5" />
                </button>
                <div className="pr-12">
                  <p className="text-xs font-medium text-amber-700 dark:text-amber-400 mb-1">Tafsir</p>
                  <h3 className="text-lg font-medium text-gray-900 dark:text-white">
                    {selectedSurah?.englishName} {selectedSurah?.number}:{tafsirData.ayah}
                  </h3>
                </div>
                {tafsirData.tafsirs.length > 1 && (
                  <div className="mt-4 flex gap-1.5 overflow-x-auto pb-1 scrollbar-hide" role="tablist">
                    {tafsirData.tafsirs.map((tafsir) => (
                      <button
                        key={tafsir.author}
                        role="tab"
                        aria-selected={selectedTafsirAuthor === tafsir.author}
                        onClick={() => setSelectedTafsirAuthor(tafsir.author)}
                        className={`flex-shrink-0 h-8 px-3 rounded-lg text-sm transition-colors ${selectedTafsirAuthor === tafsir.author
                          ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900 font-medium'
                          : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
                          }`}
                      >
                        {tafsir.author}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-6 sm:px-10 sm:py-8">
                <motion.div
                  key={selectedTafsirAuthor}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.2 }}
                  className="max-w-[65ch] mx-auto text-[17px] sm:text-lg leading-[1.7] text-gray-700 dark:text-gray-300 font-serif text-left"
                  dangerouslySetInnerHTML={{
                    __html: formatTafsirContent(
                      tafsirData.tafsirs.find(t => t.author === selectedTafsirAuthor)?.content ||
                      tafsirData.tafsirs[0]?.content || ''
                    )
                  }}
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function AyahAction({ onClick, active, label, icon }: { onClick: () => void; active: boolean; label: string; icon: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium transition-colors focus-ring ${active
        ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
        : 'text-gray-500 hover:text-gray-900 hover:bg-black/5 dark:text-gray-400 dark:hover:text-white dark:hover:bg-white/10'
        }`}
    >
      {icon}
      {label}
    </button>
  );
}

function SettingStepper({ label, value, max, onChange, preview }: { label: string; value: number; max: number; onChange: (v: number) => void; preview: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-2">{label}</div>
      <div className="flex items-center gap-3">
        <button
          onClick={() => onChange(Math.max(0, value - 1))}
          disabled={value === 0}
          aria-label={`Decrease ${label.toLowerCase()}`}
          className="w-9 h-9 flex items-center justify-center rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-40 text-sm"
        >
          <span className="text-xs">{preview}</span>
        </button>
        <div className="flex-1 flex items-center gap-1" aria-hidden="true">
          {Array.from({ length: max + 1 }).map((_, i) => (
            <span key={i} className={`h-1 flex-1 rounded-full ${i <= value ? 'bg-amber-500' : 'bg-gray-200 dark:bg-gray-700'}`} />
          ))}
        </div>
        <button
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value === max}
          aria-label={`Increase ${label.toLowerCase()}`}
          className="w-9 h-9 flex items-center justify-center rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-40"
        >
          <span className="text-lg">{preview}</span>
        </button>
      </div>
    </div>
  );
}

function ToggleRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="w-full flex items-center justify-between py-1.5 text-sm text-gray-700 dark:text-gray-200"
    >
      {label}
      <span className={`w-8 h-[18px] rounded-full p-0.5 transition-colors ${checked ? 'bg-amber-500' : 'bg-gray-200 dark:bg-gray-700'}`}>
        <span className={`block w-3.5 h-3.5 rounded-full bg-white shadow-sm transition-transform ${checked ? 'translate-x-[14px]' : ''}`} />
      </span>
    </button>
  );
}
