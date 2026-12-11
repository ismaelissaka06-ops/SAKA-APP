import { useState } from 'react';
import { Cloud, LogIn, Upload, X } from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { CalculatorView } from './components/CalculatorView';
import { ClientsAndFinanceView } from './components/ClientsAndFinanceView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { JournalView } from './components/JournalView';
import { RatesBoard } from './components/RatesBoard';
import { TopBar } from './components/TopBar';
import { SakaProvider, useSaka } from './context/SakaContext';
import { TEXTS } from './lib/i18n';

function SakaShell() {
  const {
    lang,
    tab,
    setTab,
    user,
    authReady,
    signInGoogle,
    legacyLocalDetected,
    dismissLegacyLocal,
    importBackup,
    phoneBackupPending,
    syncPhoneBackupToCloud,
    dismissPhoneBackup,
  } = useSaka();
  const dict = TEXTS[lang];
  const [migratedMsg, setMigratedMsg] = useState<string | null>(null);
  const [syncingPhone, setSyncingPhone] = useState(false);

  const handleMigrateBrowserLocal = async () => {
    if (!legacyLocalDetected) return;
    const res = await importBackup(legacyLocalDetected);
    dismissLegacyLocal();
    setMigratedMsg(dict.importDone(res.hkAdded, res.txAdded));
    setTimeout(() => setMigratedMsg(null), 5000);
  };

  const handleSyncPhoneBackup = async () => {
    setSyncingPhone(true);
    try {
      const res = await syncPhoneBackupToCloud();
      setMigratedMsg(dict.importDone(res.hkAdded, res.txAdded));
      setTimeout(() => setMigratedMsg(null), 5000);
    } finally {
      setSyncingPhone(false);
    }
  };

  return (
    <div className="saka-canvas min-h-screen text-slate-900 dark:text-slate-100 pb-24 md:pb-12">
      <TopBar />

      <main className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 pt-5 space-y-6">
        {/* Cloud Sync / Migration Banner */}
        {authReady && !user && (
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <Cloud className="w-5 h-5 text-[#2347d6] dark:text-[#86a0ff] shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  {dict.syncPromptTitle}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 m-0 mt-0.5">
                  {dict.syncPromptDesc}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void signInGoogle()}
                className="min-h-[42px] px-4 rounded-xl bg-[#c4123e] hover:bg-[#a60e33] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>{dict.signIn}</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('clients')}
                className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>{dict.importFileBtn}</span>
              </button>
            </div>
          </div>
        )}

        {legacyLocalDetected && user && (
          <div className="rounded-2xl border border-blue-200 dark:border-blue-900 bg-blue-50/95 dark:bg-blue-950/60 backdrop-blur-sm p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-sm font-medium text-blue-900 dark:text-blue-200">
              {dict.browserLocalFound(
                legacyLocalDetected.transactions.length,
                legacyLocalDetected.hackach.length
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleMigrateBrowserLocal()}
                className="min-h-[40px] px-4 rounded-xl bg-[#2347d6] text-white text-xs font-semibold cursor-pointer"
              >
                {dict.importBrowserLocal}
              </button>
              <button
                type="button"
                onClick={dismissLegacyLocal}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {phoneBackupPending && user && (
          <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/95 dark:bg-emerald-950/60 backdrop-blur-sm p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-sm font-medium text-emerald-900 dark:text-emerald-200">
              {dict.phoneBackupFound(phoneBackupPending.txCount, phoneBackupPending.hkCount)}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={syncingPhone}
                onClick={() => void handleSyncPhoneBackup()}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {syncingPhone ? dict.syncing : dict.syncPhoneNow}
              </button>
              <button
                type="button"
                onClick={dismissPhoneBackup}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {migratedMsg && (
          <div className="rounded-xl bg-emerald-50/95 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-4 py-3 text-sm font-medium text-emerald-700 dark:text-emerald-300">
            {migratedMsg}
          </div>
        )}

        {tab === 'calc' && (
          <div className="space-y-6">
            <div className="hidden md:block">
              <RatesBoard compact />
            </div>
            <CalculatorView />
          </div>
        )}

        {tab === 'rates' && <RatesBoard />}

        {tab === 'journal' && <JournalView />}

        {tab === 'clients' && <ClientsAndFinanceView />}
      </main>

      <footer className="relative z-10 hidden md:block max-w-7xl mx-auto px-6 py-8 text-center text-xs text-slate-400">
        SAKA · {dict.sub}
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <SakaProvider>
          <SakaShell />
        </SakaProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}
