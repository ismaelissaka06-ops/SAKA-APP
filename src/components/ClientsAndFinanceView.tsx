import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Download,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { useSaka } from '../context/SakaContext';
import { SYMBOLS, TEXTS } from '../lib/i18n';
import {
  buildExportPayload,
  formatCfa,
  formatDateTime,
  parseNum,
  parseSakaBackup,
} from '../lib/sakaMath';
import type {
  ClientContact,
  CurrencyCode,
  ExpenseCategory,
  LegacyBackupParsed,
} from '../types/saka';

const ALL_CURRENCIES: CurrencyCode[] = ['TRY', 'USD', 'EUR', 'USDT'];

export function ClientsAndFinanceView() {
  const {
    lang,
    settings,
    hackach,
    transactions,
    clients,
    expenses,
    updateSettings,
    saveClient,
    deleteClient,
    addExpense,
    deleteExpense,
    importBackup,
    prefillCalcForClient,
  } = useSaka();
  const dict = TEXTS[lang];

  // Clients state
  const [clientQuery, setClientQuery] = useState('');
  const [clientFormOpen, setClientFormOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientContact | null>(null);
  const [cName, setCName] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cBenef, setCBenef] = useState('');
  const [cWay, setCWay] = useState('');
  const [cAcc, setCAcc] = useState('');
  const [cNotes, setCNotes] = useState('');

  // Expenses state
  const [eLabel, setELabel] = useState('');
  const [eCat, setECat] = useState<ExpenseCategory>('frais_transfert');
  const [eAmt, setEAmt] = useState('');

  // Settings & Backup state
  const [fundInput, setFundInput] = useState(String(settings.fundCfa));
  const [lowTry, setLowTry] = useState(String(settings.lowStockTry));
  const [lowUsd, setLowUsd] = useState(String(settings.lowStockUsd));
  const [lowEur, setLowEur] = useState(String(settings.lowStockEur));
  const [lowUsdt, setLowUsdt] = useState(String(settings.lowStockUsdt));

  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pendingImport, setPendingImport] = useState<LegacyBackupParsed | null>(null);
  const [importStatus, setImportStatus] = useState<{ msg: string; bad?: boolean } | null>(null);
  const [armedDeleteKey, setArmedDeleteKey] = useState<string | null>(null);

  React.useEffect(() => {
    setFundInput(String(settings.fundCfa));
    setLowTry(String(settings.lowStockTry));
    setLowUsd(String(settings.lowStockUsd));
    setLowEur(String(settings.lowStockEur));
    setLowUsdt(String(settings.lowStockUsdt));
  }, [
    settings.fundCfa,
    settings.lowStockTry,
    settings.lowStockUsd,
    settings.lowStockEur,
    settings.lowStockUsdt,
  ]);

  const clientMetrics = useMemo(() => {
    const map = new Map<string, { volume: number; debt: number; count: number }>();
    for (const tx of transactions) {
      const key = tx.client.trim().toLowerCase();
      const prev = map.get(key) || { volume: 0, debt: 0, count: 0 };
      const due =
        tx.direction === 'fx_to_cfa'
          ? 0
          : Math.max(0, tx.paid - (tx.clientPaidCfa ?? tx.paid));
      map.set(key, {
        volume: prev.volume + tx.paid,
        debt: prev.debt + due,
        count: prev.count + 1,
      });
    }
    return map;
  }, [transactions]);

  const filteredClients = useMemo(() => {
    const q = clientQuery.trim().toLowerCase();
    return clients
      .filter(
        (c) =>
          !q ||
          [c.name, c.phone, c.defaultBenef, c.defaultWay, c.defaultBenefAccount]
            .join(' ')
            .toLowerCase()
            .includes(q)
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [clients, clientQuery]);

  const sortedExpenses = useMemo(
    () => [...expenses].sort((a, b) => String(b.date).localeCompare(String(a.date))),
    [expenses]
  );

  const openClientNew = () => {
    setEditingClient(null);
    setCName('');
    setCPhone('');
    setCBenef('');
    setCWay('');
    setCAcc('');
    setCNotes('');
    setClientFormOpen(true);
  };

  const openClientEdit = (c: ClientContact) => {
    setEditingClient(c);
    setCName(c.name);
    setCPhone(c.phone);
    setCBenef(c.defaultBenef);
    setCWay(c.defaultWay);
    setCAcc(c.defaultBenefAccount);
    setCNotes(c.notes);
    setClientFormOpen(true);
  };

  const handleSaveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim()) return;
    await saveClient(
      {
        name: cName,
        phone: cPhone,
        defaultBenef: cBenef,
        defaultWay: cWay,
        defaultBenefAccount: cAcc,
        notes: cNotes,
      },
      editingClient?.id
    );
    setClientFormOpen(false);
    setEditingClient(null);
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseNum(eAmt);
    if (!eLabel.trim() || amt <= 0) return;
    await addExpense({
      date: new Date().toISOString(),
      label: eLabel,
      category: eCat,
      amountCfa: amt,
    });
    setELabel('');
    setEAmt('');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseSakaBackup(text);
      setPendingImport(parsed);
      setImportStatus({
        msg: dict.importPreview(parsed.hackach.length, parsed.transactions.length),
      });
    } catch {
      setPendingImport(null);
      setImportStatus({ msg: dict.importBad, bad: true });
    }
  };

  const handleParsePaste = () => {
    try {
      const parsed = parseSakaBackup(pasteText);
      setPendingImport(parsed);
      setImportStatus({
        msg: dict.importPreview(parsed.hackach.length, parsed.transactions.length),
      });
    } catch {
      setPendingImport(null);
      setImportStatus({ msg: dict.importBad, bad: true });
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingImport) return;
    const res = await importBackup(pendingImport);
    setImportStatus({ msg: dict.importDone(res.hkAdded, res.txAdded) });
    setPendingImport(null);
    setPasteText('');
    setPasteOpen(false);
  };

  const handleExport = () => {
    const json = buildExportPayload({
      settings,
      hackach,
      transactions,
      clients,
      expenses,
    });
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `saka-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    setImportStatus({ msg: dict.bkDone });
  };

  const toggleCurrency = (c: CurrencyCode) => {
    const has = settings.currencies.includes(c);
    if (has && settings.currencies.length === 1) return;
    const next = has
      ? settings.currencies.filter((x) => x !== c)
      : [...settings.currencies, c];
    void updateSettings({ currencies: next });
  };

  const armDelete = (key: string, fn: () => void) => {
    if (armedDeleteKey === key) {
      fn();
      setArmedDeleteKey(null);
      return;
    }
    setArmedDeleteKey(key);
    setTimeout(() => {
      setArmedDeleteKey((curr) => (curr === key ? null : curr));
    }, 3000);
  };

  const catLabel = (c: ExpenseCategory) => {
    if (c === 'banque') return dict.catBank;
    if (c === 'mobile_money') return dict.catMobile;
    if (c === 'autre') return dict.catOther;
    return dict.catTransfer;
  };

  return (
    <div className="space-y-6">
      {/* 1. Regular Clients Directory (Primary Purpose) */}
      <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white m-0">
              {dict.clientsTitle}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 mb-0">
              {dict.clientsDesc}
            </p>
          </div>
          <button
            type="button"
            onClick={openClientNew}
            className="min-h-[42px] px-4 rounded-xl bg-[#2347d6] hover:bg-[#1b3ab6] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{dict.addClient}</span>
          </button>
        </div>

        <input
          value={clientQuery}
          onChange={(e) => setClientQuery(e.target.value)}
          placeholder={dict.search}
          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
        />

        {clientFormOpen && (
          <form
            onSubmit={(e) => void handleSaveClient(e)}
            className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3"
          >
            <div>
              <label className="block text-xs text-slate-500 mb-1">{dict.client} *</label>
              <input
                required
                value={cName}
                onChange={(e) => setCName(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">{dict.phone}</label>
              <input
                value={cPhone}
                onChange={(e) => setCPhone(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">{dict.benef}</label>
              <input
                value={cBenef}
                onChange={(e) => setCBenef(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">{dict.way}</label>
              <input
                value={cWay}
                onChange={(e) => setCWay(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs text-slate-500 mb-1">{dict.benefAccount}</label>
              <input
                value={cAcc}
                onChange={(e) => setCAcc(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono"
              />
            </div>
            <div className="sm:col-span-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setClientFormOpen(false)}
                className="min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                {dict.cancel}
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-4 rounded-lg bg-[#2347d6] text-white text-xs font-semibold cursor-pointer"
              >
                {dict.save}
              </button>
            </div>
          </form>
        )}

        {filteredClients.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{dict.clientsEmpty}</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredClients.map((c) => {
              const stats = clientMetrics.get(c.name.trim().toLowerCase()) || {
                volume: 0,
                debt: 0,
                count: 0,
              };
              return (
                <div
                  key={c.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white text-sm">
                      {c.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {[c.phone, c.defaultBenef, c.defaultWay, c.defaultBenefAccount]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {stats.count} {dict.tx} · {dict.clientVolume} :{' '}
                      {formatCfa(stats.volume, lang)}
                      {stats.debt > 0 && (
                        <span className="text-rose-600 dark:text-rose-400 font-semibold">
                          {' '}
                          · {dict.clientDebt} : {formatCfa(stats.debt, lang)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => prefillCalcForClient(c)}
                      className="min-h-[38px] px-3.5 rounded-lg bg-[#2347d6] hover:bg-[#1b3ab6] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>{dict.newTxForClient}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openClientEdit(c)}
                      aria-label={dict.edit}
                      className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        armDelete(`c-${c.id}`, () => void deleteClient(c.id))
                      }
                      aria-label={dict.del}
                      className={`min-h-[38px] px-2 inline-flex items-center gap-1 rounded-lg text-xs font-semibold cursor-pointer ${
                        armedDeleteKey === `c-${c.id}`
                          ? 'bg-rose-50 dark:bg-rose-950 text-rose-600 dark:text-rose-400'
                          : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Trash2 className="w-4 h-4" />
                      {armedDeleteKey === `c-${c.id}` && <span>{dict.confirm}</span>}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 2. Expenses & Settings + Backup Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm p-5 shadow-sm space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white m-0">
            {dict.expensesTitle}
          </h2>

          <form onSubmit={(e) => void handleAddExpense(e)} className="space-y-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">
                {dict.expenseLabel}
              </label>
              <input
                required
                value={eLabel}
                onChange={(e) => setELabel(e.target.value)}
                maxLength={160}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs text-slate-500 mb-1">
                  {dict.expenseCat}
                </label>
                <select
                  value={eCat}
                  onChange={(e) => setECat(e.target.value as ExpenseCategory)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="frais_transfert">{dict.catTransfer}</option>
                  <option value="banque">{dict.catBank}</option>
                  <option value="mobile_money">{dict.catMobile}</option>
                  <option value="autre">{dict.catOther}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">CFA</label>
                <input
                  required
                  inputMode="decimal"
                  value={eAmt}
                  onChange={(e) => setEAmt(e.target.value)}
                  placeholder="2500"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full min-h-[42px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-sm font-semibold cursor-pointer"
            >
              {dict.addExpense}
            </button>
          </form>

          {sortedExpenses.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {dict.expensesEmpty}
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {sortedExpenses.slice(0, 12).map((ex) => (
                <div
                  key={ex.id}
                  className="py-2.5 flex items-center justify-between gap-2 text-sm"
                >
                  <div>
                    <div className="font-medium text-slate-900 dark:text-white">
                      {ex.label}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {formatDateTime(ex.date, lang)} · {catLabel(ex.category)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-rose-600 dark:text-rose-400 tabular-nums whitespace-nowrap">
                      -{formatCfa(ex.amountCfa, lang)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        armDelete(`e-${ex.id}`, () => void deleteExpense(ex.id))
                      }
                      aria-label={dict.del}
                      className={`min-h-[34px] px-2 rounded-lg text-xs cursor-pointer ${
                        armedDeleteKey === `e-${ex.id}`
                          ? 'bg-rose-50 dark:bg-rose-950 text-rose-600'
                          : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm p-5 shadow-sm space-y-5">
          <div className="space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white m-0">
              {dict.settings}
            </h2>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {dict.fundStart}
              </label>
              <input
                inputMode="decimal"
                value={fundInput}
                onChange={(e) => setFundInput(e.target.value)}
                onBlur={() => {
                  const val = parseNum(fundInput);
                  if (val !== settings.fundCfa) {
                    void updateSettings({ fundCfa: val });
                  }
                }}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                {dict.activeCurrencies}
              </span>
              <div className="flex flex-wrap gap-2">
                {ALL_CURRENCIES.map((c) => {
                  const active = settings.currencies.includes(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => toggleCurrency(c)}
                      className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                        active
                          ? 'border-[#2347d6] bg-blue-50 dark:bg-blue-950/60 text-[#2347d6] dark:text-blue-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-500'
                      }`}
                    >
                      {SYMBOLS[c]} {c}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                {dict.lowAlerts}
              </span>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-0.5">TRY</label>
                  <input
                    inputMode="decimal"
                    value={lowTry}
                    onChange={(e) => setLowTry(e.target.value)}
                    onBlur={() => void updateSettings({ lowStockTry: parseNum(lowTry) })}
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-0.5">USD</label>
                  <input
                    inputMode="decimal"
                    value={lowUsd}
                    onChange={(e) => setLowUsd(e.target.value)}
                    onBlur={() => void updateSettings({ lowStockUsd: parseNum(lowUsd) })}
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums"
                  />
                </div>
                {settings.currencies.includes('EUR') && (
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-0.5">EUR</label>
                    <input
                      inputMode="decimal"
                      value={lowEur}
                      onChange={(e) => setLowEur(e.target.value)}
                      onBlur={() => void updateSettings({ lowStockEur: parseNum(lowEur) })}
                      className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums"
                    />
                  </div>
                )}
                {settings.currencies.includes('USDT') && (
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-0.5">USDT</label>
                    <input
                      inputMode="decimal"
                      value={lowUsdt}
                      onChange={(e) => setLowUsdt(e.target.value)}
                      onBlur={() => void updateSettings({ lowStockUsdt: parseNum(lowUsdt) })}
                      className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white m-0">
                {dict.importOldTitle}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-0">
                {dict.importOldDesc}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <label className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#2347d6] hover:bg-[#1b3ab6] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{dict.importFileBtn}</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={(e) => void handleFileChange(e)}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={() => setPasteOpen((v) => !v)}
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {dict.importPasteBtn}
              </button>

              <button
                type="button"
                onClick={handleExport}
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{dict.exp}</span>
              </button>
            </div>

            {pasteOpen && (
              <div className="space-y-2">
                <textarea
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={dict.importPastePlaceholder}
                  className="w-full min-h-[100px] p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={handleParsePaste}
                  className="min-h-[38px] px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold cursor-pointer"
                >
                  Analyser le JSON
                </button>
              </div>
            )}

            {importStatus && (
              <div
                className={`text-xs font-medium ${
                  importStatus.bad
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {importStatus.msg}
              </div>
            )}

            {pendingImport && (
              <button
                type="button"
                onClick={() => void handleConfirmImport()}
                className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
              >
                {dict.importConfirmBtn}
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
