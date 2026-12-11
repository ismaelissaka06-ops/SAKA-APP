import React, { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useSaka } from '../context/SakaContext';
import { SYMBOLS, TEXTS } from '../lib/i18n';
import {
  cashCfa,
  formatCfa,
  formatDateTime,
  formatFx,
  formatRate,
  latestHackach,
  latestRateOf,
  parseNum,
  stockOf,
  weightedRateOf,
} from '../lib/sakaMath';
import type { CurrencyCode, HackachTransfer } from '../types/saka';

export function RatesBoard({ compact = false }: { compact?: boolean }) {
  const {
    lang,
    settings,
    hackach,
    transactions,
    expenses,
    updateSettings,
    addHackach,
    updateHackach,
    deleteHackach,
  } = useSaka();
  const dict = TEXTS[lang];

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [hCur, setHCur] = useState<CurrencyCode>(settings.currencies[0] || 'TRY');
  const [hCfa, setHCfa] = useState('');
  const [hAmt, setHAmt] = useState('');
  const [hNote, setHNote] = useState('');
  const [hDate, setHDate] = useState('');
  const [armedDeleteId, setArmedDeleteId] = useState<string | null>(null);
  const [feeInput, setFeeInput] = useState(String(settings.feePct).replace('.', ','));

  React.useEffect(() => {
    setFeeInput(String(settings.feePct).replace('.', ','));
  }, [settings.feePct]);

  const activeCurrencies = settings.currencies.length ? settings.currencies : (['TRY', 'USD'] as CurrencyCode[]);
  const cash = cashCfa(settings.fundCfa, transactions, hackach, expenses);
  const receivables = transactions.reduce(
    (sum, t) => sum + Math.max(0, t.paid - (t.clientPaidCfa ?? t.paid)),
    0
  );

  const sortedHackach = [...hackach].sort((a, b) =>
    String(b.date).localeCompare(String(a.date))
  );
  const lastSend = sortedHackach[0];

  const previewRate =
    parseNum(hAmt) > 0 && parseNum(hCfa) > 0 ? parseNum(hCfa) / parseNum(hAmt) : 0;

  const thresholdFor = (cur: CurrencyCode): number => {
    if (cur === 'TRY') return settings.lowStockTry;
    if (cur === 'USD') return settings.lowStockUsd;
    if (cur === 'EUR') return settings.lowStockEur;
    return settings.lowStockUsdt;
  };

  const openNew = () => {
    setEditingId(null);
    setHCur(activeCurrencies[0] || 'TRY');
    setHCfa('');
    setHAmt('');
    setHNote('');
    setHDate(new Date().toISOString().slice(0, 16));
    setFormOpen(true);
  };

  const openEdit = (h: HackachTransfer) => {
    setEditingId(h.id);
    setHCur(h.cur);
    setHCfa(String(h.cfa));
    setHAmt(String(h.amt));
    setHNote(h.note || '');
    setHDate(h.date ? h.date.slice(0, 16) : new Date().toISOString().slice(0, 16));
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cfa = parseNum(hCfa);
    const amt = parseNum(hAmt);
    if (cfa <= 0 || amt <= 0) return;
    const isoDate = hDate ? new Date(hDate).toISOString() : new Date().toISOString();

    if (editingId) {
      await updateHackach(editingId, { cur: hCur, cfa, amt, note: hNote, date: isoDate });
    } else {
      await addHackach({ cur: hCur, cfa, amt, note: hNote, date: isoDate });
    }
    setFormOpen(false);
    setEditingId(null);
    setHCfa('');
    setHAmt('');
    setHNote('');
  };

  const handleDeleteClick = (id: string) => {
    if (armedDeleteId === id) {
      void deleteHackach(id);
      setArmedDeleteId(null);
      return;
    }
    setArmedDeleteId(id);
    setTimeout(() => {
      setArmedDeleteId((curr) => (curr === id ? null : curr));
    }, 3000);
  };

  return (
    <section aria-label="HACKACH" className="space-y-4">
      <div className="rounded-2xl bg-gradient-to-br from-[#c4123e] to-[#7b0d32] dark:from-[#4a0b22] dark:to-[#200a1c] text-white p-4 sm:p-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {activeCurrencies.map((cur) => {
            const rate = latestRateOf(hackach, cur);
            const avg = weightedRateOf(hackach, cur);
            return (
              <div
                key={`rate-${cur}`}
                className="rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 p-3.5"
              >
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {dict.hkRate} · 1 {SYMBOLS[cur]}
                </div>
                <div className="font-display text-xl sm:text-2xl font-bold text-[#c4123e] dark:text-[#ff5a7a] tabular-nums mt-0.5 truncate">
                  {rate ? `${formatRate(rate, lang)} CFA` : dict.noRate}
                </div>
                {avg > 0 && Math.abs(avg - rate) > 0.001 && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                    {dict.rateWeighted} : {formatRate(avg, lang)}
                  </div>
                )}
              </div>
            );
          })}

          {activeCurrencies.map((cur) => {
            const stock = stockOf(hackach, transactions, cur);
            const hasBatch = Boolean(latestHackach(hackach, cur)) || stock !== 0;
            if (!hasBatch && cur !== 'TRY' && cur !== 'USD') return null;
            const thresh = thresholdFor(cur);
            const isLow = stock < 0 || (thresh > 0 && stock < thresh && hasBatch);
            return (
              <div
                key={`stock-${cur}`}
                className="rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 p-3.5"
              >
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {dict.stock} {cur}
                </div>
                <div
                  className={`font-display text-xl sm:text-2xl font-bold tabular-nums mt-0.5 truncate ${
                    stock < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : isLow
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {formatFx(stock, cur, lang)}
                </div>
                {isLow && (
                  <div className="text-[11px] text-amber-600 dark:text-amber-400 font-medium mt-0.5">
                    {dict.lowThresh(formatFx(stock, cur, lang))}
                  </div>
                )}
              </div>
            );
          })}

          <div className="rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 p-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">{dict.cash}</div>
            <div
              className={`font-display text-xl sm:text-2xl font-bold tabular-nums mt-0.5 truncate ${
                cash < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'
              }`}
            >
              {formatCfa(cash, lang)}
            </div>
            {receivables > 0 && (
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                {dict.receivables} : {formatCfa(receivables, lang)}
              </div>
            )}
          </div>

          <div className="rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 p-3.5 flex flex-col justify-between">
            <label
              htmlFor="sFeeGlobal"
              className="text-xs text-slate-500 dark:text-slate-400"
            >
              {dict.myFee}
            </label>
            <div className="flex items-center gap-1.5 mt-1">
              <input
                id="sFeeGlobal"
                inputMode="decimal"
                value={feeInput}
                onChange={(e) => setFeeInput(e.target.value)}
                onBlur={() => {
                  const v = parseNum(feeInput);
                  if (v >= 0 && v < 100 && v !== settings.feePct) {
                    void updateSettings({ feePct: v });
                  }
                }}
                className="w-24 min-h-[40px] px-2.5 py-1 rounded-lg border-2 border-[#c4123e] dark:border-[#ff5a7a] bg-white dark:bg-slate-950 font-display text-lg font-bold text-[#c4123e] dark:text-[#ff5a7a] tabular-nums"
              />
              <span className="font-display text-lg font-bold text-[#c4123e] dark:text-[#ff5a7a]">
                %
              </span>
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs sm:text-sm text-white/90 m-0 tabular-nums">
            {lastSend
              ? `${dict.lastSend} : ${formatDateTime(lastSend.date, lang)} · ${formatCfa(
                  lastSend.cfa,
                  lang
                )} → ${formatFx(lastSend.amt, lastSend.cur, lang)}`
              : dict.noSend}
          </p>
          <button
            type="button"
            onClick={openNew}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-white text-[#a60e33] hover:bg-rose-50 font-semibold text-sm inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{dict.hkAdd}</span>
          </button>
        </div>

        {formOpen && (
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="mt-4 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {dict.currency}
              </label>
              <select
                value={hCur}
                onChange={(e) => setHCur(e.target.value as CurrencyCode)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {activeCurrencies.map((c) => (
                  <option key={c} value={c}>
                    {SYMBOLS[c]} {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {dict.hkCfa}
              </label>
              <input
                inputMode="decimal"
                required
                value={hCfa}
                onChange={(e) => setHCfa(e.target.value)}
                placeholder="1000000"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {dict.hkGot} ({SYMBOLS[hCur]})
              </label>
              <input
                inputMode="decimal"
                required
                value={hAmt}
                onChange={(e) => setHAmt(e.target.value)}
                placeholder="50000"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {dict.note}
              </label>
              <input
                value={hNote}
                onChange={(e) => setHNote(e.target.value)}
                maxLength={280}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 min-h-[44px] px-4 rounded-lg bg-[#c4123e] hover:bg-[#a60e33] text-white text-sm font-semibold cursor-pointer"
              >
                {dict.save}
              </button>
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setEditingId(null);
                }}
                className="min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium cursor-pointer"
              >
                {dict.cancel}
              </button>
            </div>

            {previewRate > 0 && (
              <div className="sm:col-span-2 lg:col-span-5 text-sm text-slate-700 dark:text-slate-200 tabular-nums pt-1">
                {dict.rateIs} :{' '}
                <strong className="text-[#c4123e] dark:text-[#ff5a7a]">
                  1 {SYMBOLS[hCur]} = {formatRate(previewRate, lang)} CFA
                </strong>
              </div>
            )}
          </form>
        )}
      </div>

      {!compact && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white mb-3">
            {dict.hist}
          </h2>
          {sortedHackach.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">{dict.noSend}</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {sortedHackach.map((h) => {
                const r = h.amt > 0 ? h.cfa / h.amt : 0;
                return (
                  <div
                    key={h.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
                  >
                    <div className="space-y-0.5">
                      <div className="font-medium text-slate-900 dark:text-white tabular-nums">
                        {formatCfa(h.cfa, lang)} → {formatFx(h.amt, h.cur, lang)}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatDateTime(h.date, lang)} · 1 {SYMBOLS[h.cur]} ={' '}
                        {formatRate(r, lang)} CFA
                        {h.note ? ` · ${h.note}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(h)}
                        className="min-h-[38px] px-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>{dict.edit}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteClick(h.id)}
                        className={`min-h-[38px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                          armedDeleteId === h.id
                            ? 'bg-rose-50 dark:bg-rose-950 text-rose-600 dark:text-rose-400'
                            : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{armedDeleteId === h.id ? dict.confirm : dict.del}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
