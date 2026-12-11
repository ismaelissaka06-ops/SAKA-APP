import {
  ArrowLeftRight,
  Calculator,
  Cloud,
  CloudOff,
  ListOrdered,
  LogIn,
  LogOut,
  Moon,
  RefreshCw,
  Sun,
  Users,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useSaka } from '../context/SakaContext';
import { TEXTS } from '../lib/i18n';
import type { TabKey } from '../types/saka';

export function SakaAnimatedBrand({
  compact = false,
  lightSurface = false,
}: {
  compact?: boolean;
  lightSurface?: boolean;
}) {
  const letters = ['S', 'A', 'K', 'A'];
  return (
    <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <motion.div
        whileHover={{ scale: 1.07, rotate: -3 }}
        whileTap={{ scale: 0.95 }}
        transition={{ type: 'spring', stiffness: 360, damping: 20 }}
        className="relative"
      >
        <svg
          viewBox="0 0 44 44"
          className={compact ? 'w-8 h-8 shrink-0' : 'w-9 h-9 shrink-0'}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="sakaLogoGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#e0194a" />
              <stop offset="1" stopColor="#2347d6" />
            </linearGradient>
          </defs>
          <rect width="44" height="44" rx="12" fill="url(#sakaLogoGrad)" />
          <motion.path
            d="M12 17h17l-4-4"
            fill="none"
            stroke="#fff"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            animate={{ x: [0, 2.5, 0] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.path
            d="M32 27H15l4 4"
            fill="none"
            stroke="#fff"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            animate={{ x: [0, -2.5, 0] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
          />
        </svg>
      </motion.div>

      <div className="flex items-baseline gap-0.5 font-display text-xl font-bold tracking-[0.02em] select-none">
        {letters.map((ch, idx) => (
          <motion.span
            key={idx}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            whileHover={{ y: -2 }}
            transition={{
              duration: 0.35,
              delay: idx * 0.06,
              ease: [0.16, 1, 0.3, 1],
            }}
            className={
              lightSurface
                ? 'text-[#c4123e]'
                : 'text-[#c4123e] dark:text-[#ff5a7a]'
            }
          >
            {ch}
          </motion.span>
        ))}
      </div>
    </div>
  );
}

export function TopBar() {
  const {
    lang,
    setLang,
    dark,
    toggleDark,
    tab,
    setTab,
    user,
    syncState,
    signInGoogle,
    signOutUser,
  } = useSaka();
  const dict = TEXTS[lang];

  const navItems: Array<{ key: TabKey; label: string; icon: typeof Calculator }> = [
    { key: 'calc', label: dict.tCalc, icon: Calculator },
    { key: 'rates', label: dict.tRates, icon: ArrowLeftRight },
    { key: 'journal', label: dict.tLog, icon: ListOrdered },
    { key: 'clients', label: dict.tClients, icon: Users },
  ];

  const handleTabClick = (next: TabKey) => {
    setTab(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-950/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => handleTabClick('calc')}
            className="text-left whitespace-nowrap shrink-0 cursor-pointer"
          >
            <SakaAnimatedBrand />
          </button>

          <nav className="hidden md:flex items-center gap-1" aria-label="Navigation">
            {navItems.map((item) => {
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleTabClick(item.key)}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/80 dark:hover:bg-slate-800/70'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className="hidden lg:inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mr-1 whitespace-nowrap"
              title={user?.email || undefined}
            >
              {syncState === 'cloud' && (
                <Cloud className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              )}
              {syncState === 'syncing' && (
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-600" />
              )}
              {syncState === 'local' && <CloudOff className="w-3.5 h-3.5 text-slate-400" />}
              <span>
                {syncState === 'cloud'
                  ? dict.syncCloud
                  : syncState === 'syncing'
                    ? dict.syncing
                    : dict.syncLocal}
              </span>
            </span>

            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 p-0.5">
              <button
                type="button"
                onClick={() => setLang('fr')}
                className={`min-h-[34px] px-2.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  lang === 'fr'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                FR
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`min-h-[34px] px-2.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  lang === 'en'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={toggleDark}
              aria-label={dark ? dict.light : dict.dark}
              title={dark ? dict.light : dict.dark}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {user ? (
              <button
                type="button"
                onClick={() => void signOutUser()}
                title={user.email || dict.signOut}
                className="min-h-[40px] px-3 py-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{dict.signOut}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void signInGoogle()}
                className="min-h-[40px] px-3.5 py-2 inline-flex items-center gap-1.5 rounded-lg bg-[#c4123e] hover:bg-[#a60e33] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{dict.signIn}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md grid grid-cols-4 px-2 py-1"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handleTabClick(item.key)}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-semibold transition-colors cursor-pointer ${
                active
                  ? 'text-[#c4123e] dark:text-[#ff5a7a]'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="truncate max-w-full px-1">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
