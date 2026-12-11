import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  generateId,
  generateRefCode,
  parseSakaBackup,
  sanitizeId,
} from '../lib/sakaMath';
import type {
  CalcState,
  ClientContact,
  CurrencyCode,
  Expense,
  HackachTransfer,
  LangCode,
  LegacyBackupParsed,
  PayoutStatus,
  TabKey,
  Transaction,
  WorkspaceSettings,
} from '../types/saka';

const DEFAULT_SETTINGS: WorkspaceSettings = {
  uid: 'local',
  email: '',
  displayName: 'SAKA',
  feePct: 2.5,
  fundCfa: 0,
  currencies: ['TRY', 'USD'],
  lowStockTry: 2000,
  lowStockUsd: 100,
  lowStockEur: 100,
  lowStockUsdt: 100,
  rateModeTry: 'auto',
  rateModeUsd: 'auto',
  rateModeEur: 'auto',
  rateModeUsdt: 'auto',
  manualRateTry: 0,
  manualRateUsd: 0,
  manualRateEur: 0,
  manualRateUsdt: 0,
  stockOffsetTry: 0,
  stockOffsetUsd: 0,
  stockOffsetEur: 0,
  stockOffsetUsdt: 0,
};

const DEFAULT_CALC: CalcState = {
  cur: 'TRY',
  mode: 'depot',
  amount: 100000,
  feeOverride: '',
  rateMode: 'latest',
  clientPaymentStatus: 'encaisse',
  clientPaidCfaInput: '',
};

interface SakaContextValue {
  lang: LangCode;
  setLang: (l: LangCode) => void;
  dark: boolean;
  toggleDark: () => void;
  tab: TabKey;
  setTab: (t: TabKey) => void;
  user: User | null;
  authReady: boolean;
  syncState: 'cloud' | 'local' | 'syncing';
  signInGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  settings: WorkspaceSettings;
  hackach: HackachTransfer[];
  transactions: Transaction[];
  clients: ClientContact[];
  expenses: Expense[];
  calc: CalcState;
  setCalc: React.Dispatch<React.SetStateAction<CalcState>>;
  updateSettings: (
    patch: Partial<Omit<WorkspaceSettings, 'uid' | 'email'>>
  ) => Promise<void>;
  addHackach: (input: {
    cur: CurrencyCode;
    cfa: number;
    amt: number;
    note: string;
    date?: string;
  }) => Promise<void>;
  updateHackach: (
    id: string,
    patch: Pick<HackachTransfer, 'cur' | 'cfa' | 'amt' | 'note' | 'date'>
  ) => Promise<void>;
  deleteHackach: (id: string) => Promise<void>;
  addTransaction: (
    input: Omit<Transaction, 'id' | 'ownerId' | 'refCode'>
  ) => Promise<Transaction>;
  updateTransaction: (
    id: string,
    patch: Partial<Omit<Transaction, 'id' | 'ownerId' | 'refCode'>>
  ) => Promise<void>;
  toggleTransactionStatus: (id: string) => Promise<void>;
  deleteTransaction: (id: string) => Promise<void>;
  saveClient: (
    input: Omit<ClientContact, 'id' | 'ownerId'>,
    existingId?: string
  ) => Promise<void>;
  deleteClient: (id: string) => Promise<void>;
  addExpense: (input: Omit<Expense, 'id' | 'ownerId'>) => Promise<void>;
  deleteExpense: (id: string) => Promise<void>;
  importBackup: (parsed: LegacyBackupParsed) => Promise<{ hkAdded: number; txAdded: number }>;
  legacyLocalDetected: LegacyBackupParsed | null;
  dismissLegacyLocal: () => void;
  phoneBackupPending: { hkCount: number; txCount: number } | null;
  syncPhoneBackupToCloud: () => Promise<{ hkAdded: number; txAdded: number }>;
  dismissPhoneBackup: () => void;
  prefillCalcForClient: (client: ClientContact) => void;
  txDraftContact: {
    client: string;
    phone: string;
    benef: string;
    way: string;
    benefAccount: string;
  } | null;
  clearTxDraftContact: () => void;
}

const SakaContext = createContext<SakaContextValue | null>(null);

const LOCAL_STORE_KEY = 'saka-v2-local';
const LEGACY_LOCAL_KEY = 'caisse-data';

function loadLocalStore(): {
  settings: WorkspaceSettings;
  hackach: HackachTransfer[];
  transactions: Transaction[];
  clients: ClientContact[];
  expenses: Expense[];
} {
  try {
    const raw = localStorage.getItem(LOCAL_STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
        hackach: Array.isArray(parsed.hackach) ? parsed.hackach : [],
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
        clients: Array.isArray(parsed.clients) ? parsed.clients : [],
        expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
      };
    }
  } catch {
    // ignore corrupted local storage
  }
  return {
    settings: DEFAULT_SETTINGS,
    hackach: [],
    transactions: [],
    clients: [],
    expenses: [],
  };
}

export function SakaProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<LangCode>(() => {
    try {
      const saved = localStorage.getItem('caisse-lang');
      return saved === 'en' ? 'en' : 'fr';
    } catch {
      return 'fr';
    }
  });

  const [dark, setDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('saka-theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  });

  const [tab, setTabState] = useState<TabKey>(() => {
    try {
      const saved = localStorage.getItem('saka-v2-tab');
      if (saved === 'rates' || saved === 'journal' || saved === 'clients') {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'calc';
  });

  const [calc, setCalc] = useState<CalcState>(() => {
    try {
      const saved = localStorage.getItem('saka-v2-calc');
      if (saved) return { ...DEFAULT_CALC, ...JSON.parse(saved) };
    } catch {
      // ignore
    }
    return DEFAULT_CALC;
  });

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [syncState, setSyncState] = useState<'cloud' | 'local' | 'syncing'>('local');

  const initialLocal = useMemo(() => loadLocalStore(), []);
  const [settings, setSettings] = useState<WorkspaceSettings>(initialLocal.settings);
  const [hackach, setHackach] = useState<HackachTransfer[]>(initialLocal.hackach);
  const [transactions, setTransactions] = useState<Transaction[]>(initialLocal.transactions);
  const [clients, setClients] = useState<ClientContact[]>(initialLocal.clients);
  const [expenses, setExpenses] = useState<Expense[]>(initialLocal.expenses);

  const [legacyLocalDetected, setLegacyLocalDetected] = useState<LegacyBackupParsed | null>(() => {
    try {
      const raw = localStorage.getItem(LEGACY_LOCAL_KEY);
      if (!raw) return null;
      const parsed = parseSakaBackup(raw);
      if (parsed.transactions.length > 0 || parsed.hackach.length > 0) {
        return parsed;
      }
    } catch {
      // ignore
    }
    return null;
  });

  const [phoneBackup, setPhoneBackup] = useState<LegacyBackupParsed | null>(null);
  const [phoneSyncDismissed, setPhoneSyncDismissed] = useState<boolean>(false);

  const [txDraftContact, setTxDraftContact] = useState<{
    client: string;
    phone: string;
    benef: string;
    way: string;
    benefAccount: string;
  } | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    try {
      localStorage.setItem('saka-theme', dark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [dark]);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem('caisse-lang', lang);
    } catch {
      // ignore
    }
  }, [lang]);

  useEffect(() => {
    try {
      localStorage.setItem('saka-v2-calc', JSON.stringify(calc));
    } catch {
      // ignore
    }
  }, [calc]);

  useEffect(() => {
    let active = true;
    fetch('/assets/aistudio/saka-sauvegarde-2026-12-11_7613b0d1.json')
      .then((res) => (res.ok ? res.text() : ''))
      .then((text) => {
        if (!active || !text) return;
        const parsed = parseSakaBackup(text);
        setPhoneBackup(parsed);
        // Hydrate empty local store so user immediately sees their phone data
        const local = loadLocalStore();
        if (local.transactions.length === 0 && local.hackach.length === 0) {
          setSettings((prev) => ({
            ...prev,
            feePct: parsed.settings.feePct,
            fundCfa: parsed.settings.fundCfa,
          }));
          setHackach(parsed.hackach.map((h) => ({ ...h, ownerId: 'local' })));
          setTransactions(parsed.transactions.map((t) => ({ ...t, ownerId: 'local' })));
          const clientMap = new Map<string, ClientContact>();
          for (const tx of parsed.transactions) {
            const key = tx.client.trim().toLowerCase();
            if (key && !clientMap.has(key)) {
              clientMap.set(key, {
                id: sanitizeId(`c_${tx.id}`, 'c'),
                ownerId: 'local',
                name: tx.client,
                phone: tx.phone,
                defaultBenef: tx.benef,
                defaultWay: tx.way,
                defaultBenefAccount: tx.benefAccount,
                notes: '',
              });
            } else if (key) {
              const existing = clientMap.get(key)!;
              clientMap.set(key, {
                ...existing,
                phone: existing.phone || tx.phone,
                defaultBenef: existing.defaultBenef || tx.benef,
                defaultWay: existing.defaultWay || tx.way,
                defaultBenefAccount: existing.defaultBenefAccount || tx.benefAccount,
              });
            }
          }
          setClients([...clientMap.values()]);
        }
      })
      .catch(() => {
        // ignore if asset unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!user) {
      try {
        localStorage.setItem(
          LOCAL_STORE_KEY,
          JSON.stringify({ settings, hackach, transactions, clients, expenses })
        );
      } catch {
        // ignore
      }
    }
  }, [user, settings, hackach, transactions, clients, expenses]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAuthReady(true);
      setWorkspaceReady(false);

      if (!u) {
        const local = loadLocalStore();
        setSettings(local.settings);
        setHackach(local.hackach);
        setTransactions(local.transactions);
        setClients(local.clients);
        setExpenses(local.expenses);
        setSyncState('local');
        return;
      }

      setSyncState('syncing');
      const userRef = doc(db, 'users', u.uid);
      try {
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          await setDoc(userRef, {
            uid: u.uid,
            email: (u.email || 'user@saka.app').slice(0, 200),
            displayName: (u.displayName || 'SAKA').slice(0, 120),
            feePct: 2.5,
            fundCfa: 0,
            currencies: ['TRY', 'USD'],
            lowStockTry: 2000,
            lowStockUsd: 100,
            lowStockEur: 100,
            lowStockUsdt: 100,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        setWorkspaceReady(true);
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `users/${u.uid}`);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user || !workspaceReady) return;
    const uid = user.uid;

    const unsubUser = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setSettings({
            uid,
            email: String(d.email || ''),
            displayName: String(d.displayName || 'SAKA'),
            feePct: Number(d.feePct ?? 2.5),
            fundCfa: Number(d.fundCfa ?? 0),
            currencies: Array.isArray(d.currencies)
              ? (d.currencies as CurrencyCode[])
              : ['TRY', 'USD'],
            lowStockTry: Number(d.lowStockTry ?? 2000),
            lowStockUsd: Number(d.lowStockUsd ?? 100),
            lowStockEur: Number(d.lowStockEur ?? 100),
            lowStockUsdt: Number(d.lowStockUsdt ?? 100),
            rateModeTry: d.rateModeTry === 'manual' ? 'manual' : 'auto',
            rateModeUsd: d.rateModeUsd === 'manual' ? 'manual' : 'auto',
            rateModeEur: d.rateModeEur === 'manual' ? 'manual' : 'auto',
            rateModeUsdt: d.rateModeUsdt === 'manual' ? 'manual' : 'auto',
            manualRateTry: Number(d.manualRateTry ?? 0),
            manualRateUsd: Number(d.manualRateUsd ?? 0),
            manualRateEur: Number(d.manualRateEur ?? 0),
            manualRateUsdt: Number(d.manualRateUsdt ?? 0),
            stockOffsetTry: Number(d.stockOffsetTry ?? 0),
            stockOffsetUsd: Number(d.stockOffsetUsd ?? 0),
            stockOffsetEur: Number(d.stockOffsetEur ?? 0),
            stockOffsetUsdt: Number(d.stockOffsetUsdt ?? 0),
          });
        }
        setSyncState('cloud');
      },
      (error) => handleFirestoreError(error, OperationType.GET, `users/${uid}`)
    );

    const unsubHk = onSnapshot(
      query(collection(db, 'users', uid, 'hackach'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        setHackach(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: String(x.id || d.id),
              ownerId: String(x.ownerId || uid),
              date: String(x.date || ''),
              cur: x.cur as CurrencyCode,
              cfa: Number(x.cfa || 0),
              amt: Number(x.amt || 0),
              note: String(x.note || ''),
            };
          })
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/hackach`)
    );

    const unsubTx = onSnapshot(
      query(collection(db, 'users', uid, 'transactions'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        setTransactions(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: String(x.id || d.id),
              ownerId: String(x.ownerId || uid),
              refCode: String(x.refCode || 'SAKA'),
              date: String(x.date || ''),
              cur: x.cur as CurrencyCode,
              mode: x.mode === 'recoit' ? 'recoit' : 'depot',
              client: String(x.client || ''),
              phone: String(x.phone || ''),
              benef: String(x.benef || ''),
              way: String(x.way || ''),
              benefAccount: String(x.benefAccount || ''),
              note: String(x.note || ''),
              paid: Number(x.paid || 0),
              clientPaidCfa: Number(x.clientPaidCfa ?? x.paid ?? 0),
              clientPaymentStatus:
                x.clientPaymentStatus === 'credit' || x.clientPaymentStatus === 'partiel'
                  ? x.clientPaymentStatus
                  : 'encaisse',
              fee: Number(x.fee || 0),
              feePct: Number(x.feePct ?? 2.5),
              sent: Number(x.sent || 0),
              rate: Number(x.rate || 0),
              recv: Number(x.recv || 0),
              gain: Number(x.gain || 0),
              status: x.status === 'paye' ? 'paye' : 'attente',
            };
          })
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/transactions`)
    );

    const unsubClients = onSnapshot(
      query(collection(db, 'users', uid, 'clients'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        setClients(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: String(x.id || d.id),
              ownerId: String(x.ownerId || uid),
              name: String(x.name || ''),
              phone: String(x.phone || ''),
              defaultBenef: String(x.defaultBenef || ''),
              defaultWay: String(x.defaultWay || ''),
              defaultBenefAccount: String(x.defaultBenefAccount || ''),
              notes: String(x.notes || ''),
            };
          })
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/clients`)
    );

    const unsubExpenses = onSnapshot(
      query(collection(db, 'users', uid, 'expenses'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        setExpenses(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: String(x.id || d.id),
              ownerId: String(x.ownerId || uid),
              date: String(x.date || ''),
              label: String(x.label || ''),
              category:
                x.category === 'banque' || x.category === 'mobile_money' || x.category === 'autre'
                  ? x.category
                  : 'frais_transfert',
              amountCfa: Number(x.amountCfa || 0),
            };
          })
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/expenses`)
    );

    return () => {
      unsubUser();
      unsubHk();
      unsubTx();
      unsubClients();
      unsubExpenses();
    };
  }, [authReady, user, workspaceReady]);

  const setLang = (l: LangCode) => setLangState(l);
  const toggleDark = () => setDark((prev) => !prev);
  const setTab = (t: TabKey) => {
    setTabState(t);
    try {
      localStorage.setItem('saka-v2-tab', t);
    } catch {
      // ignore
    }
  };

  const signInGoogle = async () => {
    await signInWithPopup(auth, googleProvider);
  };

  const signOutUser = async () => {
    await signOut(auth);
  };

  const updateSettings: SakaContextValue['updateSettings'] = async (patch) => {
    const next: WorkspaceSettings = {
      ...settings,
      ...patch,
      displayName: (patch.displayName ?? settings.displayName).slice(0, 120),
      feePct: Math.min(99, Math.max(0, Number(patch.feePct ?? settings.feePct))),
      fundCfa: Number(patch.fundCfa ?? settings.fundCfa),
      currencies: (patch.currencies ?? settings.currencies).slice(0, 8),
      lowStockTry: Math.max(0, Number(patch.lowStockTry ?? settings.lowStockTry)),
      lowStockUsd: Math.max(0, Number(patch.lowStockUsd ?? settings.lowStockUsd)),
      lowStockEur: Math.max(0, Number(patch.lowStockEur ?? settings.lowStockEur)),
      lowStockUsdt: Math.max(0, Number(patch.lowStockUsdt ?? settings.lowStockUsdt)),
      rateModeTry: patch.rateModeTry ?? settings.rateModeTry,
      rateModeUsd: patch.rateModeUsd ?? settings.rateModeUsd,
      rateModeEur: patch.rateModeEur ?? settings.rateModeEur,
      rateModeUsdt: patch.rateModeUsdt ?? settings.rateModeUsdt,
      manualRateTry: Math.max(0, Number(patch.manualRateTry ?? settings.manualRateTry)),
      manualRateUsd: Math.max(0, Number(patch.manualRateUsd ?? settings.manualRateUsd)),
      manualRateEur: Math.max(0, Number(patch.manualRateEur ?? settings.manualRateEur)),
      manualRateUsdt: Math.max(0, Number(patch.manualRateUsdt ?? settings.manualRateUsdt)),
      stockOffsetTry: Number(patch.stockOffsetTry ?? settings.stockOffsetTry),
      stockOffsetUsd: Number(patch.stockOffsetUsd ?? settings.stockOffsetUsd),
      stockOffsetEur: Number(patch.stockOffsetEur ?? settings.stockOffsetEur),
      stockOffsetUsdt: Number(patch.stockOffsetUsdt ?? settings.stockOffsetUsdt),
    };

    if (!user) {
      setSettings(next);
      return;
    }
    const uid = user.uid;
    try {
      await updateDoc(doc(db, 'users', uid), {
        displayName: next.displayName,
        feePct: next.feePct,
        fundCfa: next.fundCfa,
        currencies: next.currencies,
        lowStockTry: next.lowStockTry,
        lowStockUsd: next.lowStockUsd,
        lowStockEur: next.lowStockEur,
        lowStockUsdt: next.lowStockUsdt,
        rateModeTry: next.rateModeTry,
        rateModeUsd: next.rateModeUsd,
        rateModeEur: next.rateModeEur,
        rateModeUsdt: next.rateModeUsdt,
        manualRateTry: next.manualRateTry,
        manualRateUsd: next.manualRateUsd,
        manualRateEur: next.manualRateEur,
        manualRateUsdt: next.manualRateUsdt,
        stockOffsetTry: next.stockOffsetTry,
        stockOffsetUsd: next.stockOffsetUsd,
        stockOffsetEur: next.stockOffsetEur,
        stockOffsetUsdt: next.stockOffsetUsdt,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }
  };

  const addHackach: SakaContextValue['addHackach'] = async (input) => {
    const id = generateId('h');
    const ownerId = user?.uid || 'local';
    const docData: HackachTransfer = {
      id,
      ownerId,
      date: input.date || new Date().toISOString(),
      cur: input.cur,
      cfa: Math.max(1, input.cfa),
      amt: Math.max(0.01, input.amt),
      note: (input.note || '').trim().slice(0, 300),
    };

    if (!user) {
      setHackach((prev) => [...prev, docData]);
      return;
    }
    const path = `users/${user.uid}/hackach/${id}`;
    try {
      await setDoc(doc(db, 'users', user.uid, 'hackach', id), {
        ...docData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const updateHackach: SakaContextValue['updateHackach'] = async (id, patch) => {
    const clean = {
      cur: patch.cur,
      cfa: Math.max(1, patch.cfa),
      amt: Math.max(0.01, patch.amt),
      note: (patch.note || '').trim().slice(0, 300),
      date: patch.date,
    };
    if (!user) {
      setHackach((prev) => prev.map((h) => (h.id === id ? { ...h, ...clean } : h)));
      return;
    }
    const path = `users/${user.uid}/hackach/${id}`;
    try {
      await updateDoc(doc(db, 'users', user.uid, 'hackach', id), {
        ...clean,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const deleteHackach = async (id: string) => {
    if (!user) {
      setHackach((prev) => prev.filter((h) => h.id !== id));
      return;
    }
    const path = `users/${user.uid}/hackach/${id}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'hackach', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const saveClient: SakaContextValue['saveClient'] = async (input, existingId) => {
    const id = existingId ? sanitizeId(existingId, 'c') : generateId('c');
    const ownerId = user?.uid || 'local';
    const payload: ClientContact = {
      id,
      ownerId,
      name: input.name.trim().slice(0, 120),
      phone: input.phone.trim().slice(0, 40),
      defaultBenef: input.defaultBenef.trim().slice(0, 120),
      defaultWay: input.defaultWay.trim().slice(0, 80),
      defaultBenefAccount: input.defaultBenefAccount.trim().slice(0, 120),
      notes: input.notes.trim().slice(0, 300),
    };

    if (!user) {
      setClients((prev) => {
        const exists = prev.some((c) => c.id === id);
        return exists ? prev.map((c) => (c.id === id ? payload : c)) : [...prev, payload];
      });
      return;
    }

    const path = `users/${user.uid}/clients/${id}`;
    try {
      if (existingId) {
        await updateDoc(doc(db, 'users', user.uid, 'clients', id), {
          name: payload.name,
          phone: payload.phone,
          defaultBenef: payload.defaultBenef,
          defaultWay: payload.defaultWay,
          defaultBenefAccount: payload.defaultBenefAccount,
          notes: payload.notes,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'users', user.uid, 'clients', id), {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  };

  const deleteClient = async (id: string) => {
    if (!user) {
      setClients((prev) => prev.filter((c) => c.id !== id));
      return;
    }
    const path = `users/${user.uid}/clients/${id}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'clients', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const addTransaction: SakaContextValue['addTransaction'] = async (input) => {
    const id = generateId('t');
    const ownerId = user?.uid || 'local';
    const refCode = generateRefCode(transactions.length);

    const tx: Transaction = {
      ...input,
      id,
      ownerId,
      refCode,
      client: input.client.trim().slice(0, 120),
      phone: input.phone.trim().slice(0, 40),
      benef: input.benef.trim().slice(0, 120),
      way: input.way.trim().slice(0, 80),
      benefAccount: input.benefAccount.trim().slice(0, 120),
      note: input.note.trim().slice(0, 300),
    };

    if (!user) {
      setTransactions((prev) => [...prev, tx]);
    } else {
      const path = `users/${user.uid}/transactions/${id}`;
      try {
        await setDoc(doc(db, 'users', user.uid, 'transactions', id), {
          ...tx,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    }

    // Auto-upsert client directory entry
    const normalizedName = tx.client.toLowerCase();
    const existingClient = clients.find(
      (c) =>
        c.name.toLowerCase() === normalizedName ||
        (tx.phone && c.phone && c.phone === tx.phone)
    );
    if (!existingClient) {
      await saveClient({
        name: tx.client,
        phone: tx.phone,
        defaultBenef: tx.benef,
        defaultWay: tx.way,
        defaultBenefAccount: tx.benefAccount,
        notes: '',
      });
    } else if (
      (!existingClient.phone && tx.phone) ||
      (!existingClient.defaultBenef && tx.benef) ||
      (!existingClient.defaultBenefAccount && tx.benefAccount)
    ) {
      await saveClient(
        {
          name: existingClient.name,
          phone: existingClient.phone || tx.phone,
          defaultBenef: existingClient.defaultBenef || tx.benef,
          defaultWay: existingClient.defaultWay || tx.way,
          defaultBenefAccount: existingClient.defaultBenefAccount || tx.benefAccount,
          notes: existingClient.notes,
        },
        existingClient.id
      );
    }

    return tx;
  };

  const updateTransaction: SakaContextValue['updateTransaction'] = async (id, patch) => {
    const existing = transactions.find((t) => t.id === id);
    if (!existing) return;

    const merged: Transaction = {
      ...existing,
      ...patch,
      client: (patch.client ?? existing.client).trim().slice(0, 120),
      phone: (patch.phone ?? existing.phone).trim().slice(0, 40),
      benef: (patch.benef ?? existing.benef).trim().slice(0, 120),
      way: (patch.way ?? existing.way).trim().slice(0, 80),
      benefAccount: (patch.benefAccount ?? existing.benefAccount).trim().slice(0, 120),
      note: (patch.note ?? existing.note).trim().slice(0, 300),
    };

    if (!user) {
      setTransactions((prev) => prev.map((t) => (t.id === id ? merged : t)));
      return;
    }

    const path = `users/${user.uid}/transactions/${id}`;
    try {
      await updateDoc(doc(db, 'users', user.uid, 'transactions', id), {
        date: merged.date,
        cur: merged.cur,
        mode: merged.mode,
        client: merged.client,
        phone: merged.phone,
        benef: merged.benef,
        way: merged.way,
        benefAccount: merged.benefAccount,
        note: merged.note,
        paid: merged.paid,
        clientPaidCfa: merged.clientPaidCfa,
        clientPaymentStatus: merged.clientPaymentStatus,
        fee: merged.fee,
        feePct: merged.feePct,
        sent: merged.sent,
        rate: merged.rate,
        recv: merged.recv,
        gain: merged.gain,
        status: merged.status,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const toggleTransactionStatus = async (id: string) => {
    const tx = transactions.find((t) => t.id === id);
    if (!tx) return;
    const nextStatus: PayoutStatus = tx.status === 'paye' ? 'attente' : 'paye';
    if (!user) {
      setTransactions((prev) =>
        prev.map((t) => (t.id === id ? { ...t, status: nextStatus } : t))
      );
      return;
    }
    const path = `users/${user.uid}/transactions/${id}`;
    try {
      await updateDoc(doc(db, 'users', user.uid, 'transactions', id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const deleteTransaction = async (id: string) => {
    if (!user) {
      setTransactions((prev) => prev.filter((t) => t.id !== id));
      return;
    }
    const path = `users/${user.uid}/transactions/${id}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'transactions', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const addExpense: SakaContextValue['addExpense'] = async (input) => {
    const id = generateId('e');
    const ownerId = user?.uid || 'local';
    const item: Expense = {
      id,
      ownerId,
      date: input.date || new Date().toISOString(),
      label: input.label.trim().slice(0, 160),
      category: input.category,
      amountCfa: Math.max(1, Math.round(input.amountCfa)),
    };
    if (!user) {
      setExpenses((prev) => [...prev, item]);
      return;
    }
    const path = `users/${user.uid}/expenses/${id}`;
    try {
      await setDoc(doc(db, 'users', user.uid, 'expenses', id), {
        ...item,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const deleteExpense = async (id: string) => {
    if (!user) {
      setExpenses((prev) => prev.filter((e) => e.id !== id));
      return;
    }
    const path = `users/${user.uid}/expenses/${id}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'expenses', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const importBackup: SakaContextValue['importBackup'] = async (parsed) => {
    const existingHkIds = new Set(hackach.map((h) => h.id));
    const existingTxIds = new Set(transactions.map((t) => t.id));
    const existingClientIds = new Set(clients.map((c) => c.id));
    const existingExpenseIds = new Set(expenses.map((e) => e.id));

    const newHk = parsed.hackach.filter((h) => !existingHkIds.has(h.id));
    const newTx = parsed.transactions.filter((t) => !existingTxIds.has(t.id));
    const newClients = parsed.clients.filter((c) => !existingClientIds.has(c.id));
    const newExpenses = parsed.expenses.filter((e) => !existingExpenseIds.has(e.id));

    // Also auto-generate client records from imported transactions if client directory didn't exist in v1
    const clientMap = new Map<string, Omit<ClientContact, 'id' | 'ownerId'>>();
    for (const c of clients) {
      clientMap.set(c.name.toLowerCase(), c);
    }
    for (const c of newClients) {
      clientMap.set(c.name.toLowerCase(), c);
    }
    const autoClients: Array<Omit<ClientContact, 'ownerId'>> = [];
    for (const tx of newTx) {
      const key = tx.client.toLowerCase();
      if (tx.client && !clientMap.has(key)) {
        const auto = {
          id: sanitizeId(`c_${tx.id}`, 'c'),
          name: tx.client,
          phone: tx.phone,
          defaultBenef: tx.benef,
          defaultWay: tx.way,
          defaultBenefAccount: tx.benefAccount,
          notes: '',
        };
        clientMap.set(key, auto);
        if (!existingClientIds.has(auto.id)) {
          autoClients.push(auto);
        }
      }
    }

    if (!user) {
      setSettings((prev) => ({
        ...prev,
        feePct: parsed.settings.feePct,
        fundCfa: parsed.settings.fundCfa,
        currencies: parsed.settings.currencies?.length
          ? parsed.settings.currencies
          : prev.currencies,
      }));
      setHackach((prev) => [
        ...prev,
        ...newHk.map((h) => ({ ...h, ownerId: 'local' })),
      ]);
      setTransactions((prev) => [
        ...prev,
        ...newTx.map((t) => ({ ...t, ownerId: 'local' })),
      ]);
      setClients((prev) => [
        ...prev,
        ...newClients.map((c) => ({ ...c, ownerId: 'local' })),
        ...autoClients.map((c) => ({ ...c, ownerId: 'local' })),
      ]);
      setExpenses((prev) => [
        ...prev,
        ...newExpenses.map((e) => ({ ...e, ownerId: 'local' })),
      ]);
      return { hkAdded: newHk.length, txAdded: newTx.length };
    }

    const uid = user.uid;
    await updateSettings({
      feePct: parsed.settings.feePct,
      fundCfa: parsed.settings.fundCfa,
      currencies: parsed.settings.currencies?.length
        ? parsed.settings.currencies
        : settings.currencies,
    });

    const ops: Array<() => { ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [];

    for (const h of newHk) {
      ops.push(() => ({
        ref: doc(db, 'users', uid, 'hackach', h.id),
        data: {
          ...h,
          ownerId: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      }));
    }
    for (const tx of newTx) {
      ops.push(() => ({
        ref: doc(db, 'users', uid, 'transactions', tx.id),
        data: {
          ...tx,
          ownerId: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      }));
    }
    for (const c of [...newClients, ...autoClients]) {
      ops.push(() => ({
        ref: doc(db, 'users', uid, 'clients', c.id),
        data: {
          ...c,
          ownerId: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      }));
    }
    for (const e of newExpenses) {
      ops.push(() => ({
        ref: doc(db, 'users', uid, 'expenses', e.id),
        data: {
          ...e,
          ownerId: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      }));
    }

    const CHUNK = 400;
    for (let i = 0; i < ops.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const build of ops.slice(i, i + CHUNK)) {
        const { ref, data } = build();
        batch.set(ref, data);
      }
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${uid}/import`);
      }
    }

    return { hkAdded: newHk.length, txAdded: newTx.length };
  };

  const dismissLegacyLocal = () => setLegacyLocalDetected(null);

  const phoneBackupPending = useMemo(() => {
    if (!user || syncState !== 'cloud' || !phoneBackup || phoneSyncDismissed) {
      return null;
    }
    try {
      if (localStorage.getItem(`saka-phone-sync-done-${user.uid}`) === '1') {
        return null;
      }
    } catch {
      // ignore
    }
    const existingHk = new Set(hackach.map((h) => h.id));
    const existingTx = new Set(transactions.map((t) => t.id));
    const hkCount = phoneBackup.hackach.filter((h) => !existingHk.has(h.id)).length;
    const txCount = phoneBackup.transactions.filter((t) => !existingTx.has(t.id)).length;
    if (hkCount === 0 && txCount === 0) return null;
    return { hkCount, txCount };
  }, [user, syncState, phoneBackup, phoneSyncDismissed, hackach, transactions]);

  const syncPhoneBackupToCloud = async () => {
    if (!phoneBackup) return { hkAdded: 0, txAdded: 0 };
    const res = await importBackup(phoneBackup);
    if (user) {
      try {
        localStorage.setItem(`saka-phone-sync-done-${user.uid}`, '1');
      } catch {
        // ignore
      }
    }
    setPhoneSyncDismissed(true);
    return res;
  };

  const dismissPhoneBackup = () => {
    if (user) {
      try {
        localStorage.setItem(`saka-phone-sync-done-${user.uid}`, '1');
      } catch {
        // ignore
      }
    }
    setPhoneSyncDismissed(true);
  };

  const prefillCalcForClient = (client: ClientContact) => {
    setTxDraftContact({
      client: client.name,
      phone: client.phone,
      benef: client.defaultBenef,
      way: client.defaultWay,
      benefAccount: client.defaultBenefAccount,
    });
    setTab('calc');
  };

  const clearTxDraftContact = () => setTxDraftContact(null);

  return (
    <SakaContext.Provider
      value={{
        lang,
        setLang,
        dark,
        toggleDark,
        tab,
        setTab,
        user,
        authReady,
        syncState,
        signInGoogle,
        signOutUser,
        settings,
        hackach,
        transactions,
        clients,
        expenses,
        calc,
        setCalc,
        updateSettings,
        addHackach,
        updateHackach,
        deleteHackach,
        addTransaction,
        updateTransaction,
        toggleTransactionStatus,
        deleteTransaction,
        saveClient,
        deleteClient,
        addExpense,
        deleteExpense,
        importBackup,
        legacyLocalDetected,
        dismissLegacyLocal,
        phoneBackupPending,
        syncPhoneBackupToCloud,
        dismissPhoneBackup,
        prefillCalcForClient,
        txDraftContact,
        clearTxDraftContact,
      }}
    >
      {children}
    </SakaContext.Provider>
  );
}

export function useSaka(): SakaContextValue {
  const ctx = useContext(SakaContext);
  if (!ctx) throw new Error('useSaka must be used within SakaProvider');
  return ctx;
}
