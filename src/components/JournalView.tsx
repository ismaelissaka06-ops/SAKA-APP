import React, { useMemo, useState } from 'react';
import {
  Copy,
  Download,
  FileSpreadsheet,
  MessageCircle,
  Pencil,
  Receipt,
  Trash2,
  X,
} from 'lucide-react';
import { useSaka } from '../context/SakaContext';
import { getLocale, SYMBOLS, TEXTS } from '../lib/i18n';
import {
  buildReceiptText,
  buildWhatsAppUrl,
  downloadPngReceipt,
  formatCfa,
  formatDateTime,
  formatFx,
  formatRate,
  parseNum,
} from '../lib/sakaMath';
import type { ClientPaymentStatus, CurrencyCode, PayoutStatus, Transaction } from '../types/saka';

type PeriodKey = 'day' | 'week' | 'month' | 'all';
type StatusFilterKey = 'all' | 'attente' | 'paye' | 'credit';

function getPeriodStart(p: PeriodKey): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  if (p === 'day') return d;
  if (p === 'week') {
    d.setDate(d.getDate() - 6);
    return d;
  }
  if (p === 'month') {
    d.setDate(1);
    return d;
  }
  return new Date(0);
}

export function JournalView() {
  const {
    lang,
    settings,
    transactions,
    expenses,
    toggleTransactionStatus,
    updateTransaction,
    deleteTransaction,
  } = useSaka();
  const dict = TEXTS[lang];
  const locale = getLocale(lang);

  const [queryText, setQueryText] = useState('');
  const [period, setPeriod] = useState<PeriodKey>('month');
  const [currencyFilter, setCurrencyFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilterKey>('all');
  const [armedDeleteId, setArmedDeleteId] = useState<string | null>(null);
  const [csvNotice, setCsvNotice] = useState<string | null>(null);
  const [csvFallback, setCsvFallback] = useState<string | null>(null);

  const [receiptTx, setReceiptTx] = useState<Transaction | null>(null);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  const activeCurrencies = settings.currencies.length
    ? settings.currencies
    : (['TRY', 'USD'] as CurrencyCode[]);

  const filteredTx = useMemo(() => {
    const start = getPeriodStart(period);
    const q = queryText.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (new Date(tx.date) < start) return false;
        if (currencyFilter && tx.cur !== currencyFilter) return false;
        if (statusFilter === 'attente' && tx.status !== 'attente') return false;
        if (statusFilter === 'paye' && tx.status !== 'paye') return false;
        if (
          statusFilter === 'credit' &&
          (tx.direction === 'fx_to_cfa' || (tx.clientPaidCfa ?? tx.paid) >= tx.paid)
        ) {
          return false;
        }
        if (q) {
          const hay = [
            tx.refCode,
            tx.client,
            tx.benef,
            tx.phone,
            tx.way,
            tx.benefAccount,
            tx.note,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }, [transactions, period, currencyFilter, statusFilter, queryText]);

  const filteredExpenses = useMemo(() => {
    const start = getPeriodStart(period);
    return expenses.filter((e) => new Date(e.date) >= start);
  }, [expenses, period]);

  const totalCollected = filteredTx.reduce(
    (s, x) => s + (x.direction === 'fx_to_cfa' ? 0 : (x.clientPaidCfa ?? x.paid)),
    0
  );
  const totalDue = filteredTx.reduce(
    (s, x) =>
      s +
      (x.direction === 'fx_to_cfa'
        ? 0
        : Math.max(0, x.paid - (x.clientPaidCfa ?? x.paid))),
    0
  );
  const totalFees = filteredTx.reduce((s, x) => s + x.fee, 0);
  const totalExpenses = filteredExpenses.reduce((s, e) => s + e.amountCfa, 0);
  const netProfit = totalFees - totalExpenses;

  const pendingByCur = (c: CurrencyCode) =>
    filteredTx
      .filter((x) => x.direction !== 'fx_to_cfa' && x.cur === c && x.status !== 'paye')
      .reduce((s, x) => s + x.recv, 0);
  const pendingCfa = filteredTx
    .filter((x) => x.direction === 'fx_to_cfa' && x.status !== 'paye')
    .reduce((s, x) => s + x.sent, 0);

  // 7-day sparkline bars
  const last7Days = useMemo(() => {
    const days: Array<{ key: string; label: string; fees: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const isoPrefix = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString(locale, { weekday: 'short' });
      const fees = transactions
        .filter((t) => String(t.date).slice(0, 10) === isoPrefix)
        .reduce((s, t) => s + t.fee, 0);
      days.push({ key: isoPrefix, label, fees });
    }
    return days;
  }, [transactions, locale]);

  const maxDayFee = Math.max(1, ...last7Days.map((d) => d.fees));

  const handleDeleteClick = (id: string) => {
    if (armedDeleteId === id) {
      void deleteTransaction(id);
      setArmedDeleteId(null);
      return;
    }
    setArmedDeleteId(id);
    setTimeout(() => {
      setArmedDeleteId((curr) => (curr === id ? null : curr));
    }, 3000);
  };

  const handleCsvExport = async () => {
    const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = [
      dict.ref,
      dict.date,
      dict.transferDir,
      dict.client,
      dict.phone,
      dict.benef,
      dict.way,
      dict.benefAccount,
      dict.currency,
      dict.given,
      `${dict.collected} CFA`,
      `${dict.feeH} CFA`,
      `${dict.conv} CFA`,
      dict.rateIs,
      dict.recvH,
      dict.status,
    ];
    const rows = filteredTx.map((x) => {
      const isRev = x.direction === 'fx_to_cfa';
      return [
        x.refCode,
        formatDateTime(x.date, lang),
        isRev ? `${SYMBOLS[x.cur]} -> CFA` : `CFA -> ${SYMBOLS[x.cur]}`,
        x.client,
        x.phone,
        x.benef,
        x.way,
        x.benefAccount,
        x.cur,
        isRev ? `${x.recv} ${x.cur}` : `${x.paid} CFA`,
        isRev ? 0 : (x.clientPaidCfa ?? x.paid),
        x.fee,
        x.sent,
        x.rate,
        isRev ? `${x.sent} CFA` : `${x.recv} ${x.cur}`,
        x.status === 'paye' ? dict.paid : dict.wait,
      ]
        .map(q)
        .join(';');
    });
    const csv = [headers.map(q).join(';'), ...rows].join('\n');
    try {
      await navigator.clipboard.writeText(csv);
      setCsvFallback(null);
      setCsvNotice(dict.lines(filteredTx.length));
    } catch {
      setCsvFallback(csv);
      setCsvNotice(dict.blocked);
    }
    setTimeout(() => setCsvNotice(null), 4000);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white m-0">
          {dict.journal}
        </h2>
        <button
          type="button"
          onClick={() => void handleCsvExport()}
          className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>{dict.csv}</span>
        </button>
      </div>

      {csvNotice && (
        <p className="text-sm font-medium text-emerald-600 dark:text-emerald-400 m-0">
          {csvNotice}
        </p>
      )}
      {csvFallback && (
        <textarea
          readOnly
          value={csvFallback}
          className="w-full min-h-[100px] p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
        />
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-200 dark:bg-slate-800">
        <div className="bg-white dark:bg-slate-900 p-3.5">
          <div className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white tabular-nums">
            {filteredTx.length}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{dict.tx}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 p-3.5">
          <div className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white tabular-nums">
            {formatCfa(totalCollected, lang)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{dict.cashIn}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 p-3.5">
          <div
            className={`font-display text-lg sm:text-xl font-bold tabular-nums ${
              totalDue > 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {formatCfa(totalDue, lang)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{dict.receivables}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 p-3.5">
          <div className="font-display text-lg sm:text-xl font-bold text-amber-600 dark:text-amber-400 tabular-nums">
            {formatCfa(totalFees, lang)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{dict.fees}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 p-3.5">
          <div
            className={`font-display text-lg sm:text-xl font-bold tabular-nums ${
              netProfit >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatCfa(netProfit, lang)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {dict.netProfit} ({dict.expensesTotal}: {formatCfa(totalExpenses, lang)})
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 p-3.5">
          <div className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white tabular-nums leading-snug">
            {[
              ...activeCurrencies
                .filter((c) => pendingByCur(c) > 0 || c === 'TRY' || c === 'USD')
                .map((c) => formatFx(pendingByCur(c), c, lang)),
              ...(pendingCfa > 0 ? [formatCfa(pendingCfa, lang)] : []),
            ].join(' · ')}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{dict.toPay}</div>
        </div>
      </div>

      {/* 7-day fees chart */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-3">
          {dict.analyticsTitle}
        </div>
        <div className="grid grid-cols-7 gap-2 items-end h-24">
          {last7Days.map((d) => {
            const pct = d.fees > 0 ? Math.max(10, Math.round((d.fees / maxDayFee) * 100)) : 4;
            return (
              <div key={d.key} className="flex flex-col items-center gap-1 h-full justify-end">
                <div
                  title={`${d.label}: ${formatCfa(d.fees, lang)}`}
                  style={{ height: `${pct}%` }}
                  className={`w-full max-w-[36px] rounded-t-md transition-all ${
                    d.fees > 0
                      ? 'bg-[#2347d6] dark:bg-[#5b7cff]'
                      : 'bg-slate-100 dark:bg-slate-800'
                  }`}
                />
                <span className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
                  {d.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
            {dict.search}
          </label>
          <input
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
            {dict.period}
          </label>
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value as PeriodKey)}
            className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          >
            <option value="day">{dict.pDay}</option>
            <option value="week">{dict.pWeek}</option>
            <option value="month">{dict.pMonth}</option>
            <option value="all">{dict.pAll}</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
            {dict.currency}
          </label>
          <select
            value={currencyFilter}
            onChange={(e) => setCurrencyFilter(e.target.value)}
            className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          >
            <option value="">{dict.all}</option>
            {activeCurrencies.map((c) => (
              <option key={c} value={c}>
                {SYMBOLS[c]} {c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
            {dict.statusFilter}
          </label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilterKey)}
            className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          >
            <option value="all">{dict.stAll}</option>
            <option value="attente">{dict.stWait}</option>
            <option value="paye">{dict.stPaid}</option>
            <option value="credit">{dict.stCredit}</option>
          </select>
        </div>
      </div>

      {/* Transactions Table */}
      {filteredTx.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          {transactions.length ? dict.emptyF : dict.empty}
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 font-semibold">{dict.date}</th>
                  <th className="py-3 px-4 font-semibold">{dict.clientBenef}</th>
                  <th className="py-3 px-4 font-semibold text-right">{dict.given}</th>
                  <th className="py-3 px-4 font-semibold text-right">{dict.feeH}</th>
                  <th className="py-3 px-4 font-semibold text-right">{dict.recvH}</th>
                  <th className="py-3 px-4 font-semibold">{dict.status}</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTx.map((tx) => {
                  const isPaid = tx.status === 'paye';
                  const isReverse = tx.direction === 'fx_to_cfa';
                  const due = isReverse
                    ? 0
                    : Math.max(0, tx.paid - (tx.clientPaidCfa ?? tx.paid));
                  return (
                    <tr
                      key={tx.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 align-top"
                    >
                      <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                        <div>{formatDateTime(tx.date, lang)}</div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="font-mono text-[11px] text-slate-400">
                            {tx.refCode}
                          </span>
                          {isReverse && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/70 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                              {SYMBOLS[tx.cur]} → CFA
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {tx.client}
                          {tx.benef ? ` → ${tx.benef}` : ''}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {[tx.phone, tx.way, tx.benefAccount].filter(Boolean).join(' · ')}
                        </div>
                        {tx.note && (
                          <div className="text-xs text-slate-400 italic mt-0.5">
                            {tx.note}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap tabular-nums">
                        <div className="font-medium text-slate-900 dark:text-white">
                          {isReverse
                            ? formatFx(tx.recv, tx.cur, lang)
                            : formatCfa(tx.paid, lang)}
                        </div>
                        {isReverse ? (
                          <div className="text-xs text-slate-400">
                            {formatCfa(tx.paid, lang)}
                          </div>
                        ) : (
                          due > 0 && (
                            <div className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                              {dict.remainingDue}: {formatCfa(due, lang)}
                            </div>
                          )
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap tabular-nums font-medium text-amber-600 dark:text-amber-400">
                        {formatCfa(tx.fee, lang)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap tabular-nums">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {isReverse
                            ? formatCfa(tx.sent, lang)
                            : formatFx(tx.recv, tx.cur, lang)}
                        </div>
                        <div className="text-xs text-slate-400">
                          1 {SYMBOLS[tx.cur]} = {formatRate(tx.rate, lang)}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => void toggleTransactionStatus(tx.id)}
                          className={`min-h-[34px] px-3 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                            isPaid
                              ? 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-50 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {isPaid ? dict.paid : dict.wait}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setReceiptTx(tx)}
                            title={dict.copyRec}
                            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                          >
                            <Receipt className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingTx(tx)}
                            title={dict.edit}
                            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteClick(tx.id)}
                            title={dict.del}
                            className={`min-h-[36px] px-2 inline-flex items-center justify-center gap-1 rounded-lg text-xs font-semibold cursor-pointer ${
                              armedDeleteId === tx.id
                                ? 'bg-rose-50 dark:bg-rose-950 text-rose-600 dark:text-rose-400'
                                : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <Trash2 className="w-4 h-4" />
                            {armedDeleteId === tx.id && <span>{dict.confirm}</span>}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Receipt Modal */}
      {receiptTx && (
        <ReceiptModal tx={receiptTx} onClose={() => setReceiptTx(null)} />
      )}

      {/* Edit Modal */}
      {editingTx && (
        <EditTxModal
          tx={editingTx}
          onClose={() => setEditingTx(null)}
          onSave={async (patch) => {
            await updateTransaction(editingTx.id, patch);
            setEditingTx(null);
          }}
        />
      )}
    </div>
  );
}

function ReceiptModal({
  tx,
  onClose,
}: {
  tx: Transaction;
  onClose: () => void;
}) {
  const { lang } = useSaka();
  const dict = TEXTS[lang];
  const [copied, setCopied] = useState(false);

  const text = buildReceiptText(tx, lang);

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      // textarea already visible below
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white m-0">
            {tx.refCode}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <textarea
          readOnly
          value={text}
          className="w-full min-h-[210px] p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs leading-relaxed"
        />

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void copyText()}
            className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#2347d6] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Copy className="w-4 h-4" />
            <span>{copied ? dict.copied : dict.copyRec}</span>
          </button>
          <a
            href={buildWhatsAppUrl(tx.phone, text)}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-3 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <MessageCircle className="w-4 h-4" />
            <span>WhatsApp</span>
          </a>
          <button
            type="button"
            onClick={() => downloadPngReceipt(tx, lang)}
            className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>PNG</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function EditTxModal({
  tx,
  onClose,
  onSave,
}: {
  tx: Transaction;
  onClose: () => void;
  onSave: (patch: Partial<Transaction>) => Promise<void>;
}) {
  const { lang } = useSaka();
  const dict = TEXTS[lang];

  const isReverse = tx.direction === 'fx_to_cfa';

  const [client, setClient] = useState(tx.client);
  const [phone, setPhone] = useState(tx.phone);
  const [benef, setBenef] = useState(tx.benef);
  const [way, setWay] = useState(tx.way);
  const [benefAccount, setBenefAccount] = useState(tx.benefAccount);
  const [note, setNote] = useState(tx.note);
  const [status, setStatus] = useState<PayoutStatus>(tx.status);
  const [clientPaid, setClientPaid] = useState(String(tx.clientPaidCfa ?? tx.paid));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReverse) {
      await onSave({
        client,
        phone,
        benef,
        way,
        benefAccount,
        note,
        status,
      });
      return;
    }
    const paidCfa = Math.min(tx.paid, Math.max(0, Math.round(parseNum(clientPaid))));
    let payStatus: ClientPaymentStatus = 'encaisse';
    if (paidCfa <= 0 && tx.paid > 0) payStatus = 'credit';
    else if (paidCfa < tx.paid) payStatus = 'partiel';

    await onSave({
      client,
      phone,
      benef,
      way,
      benefAccount,
      note,
      status,
      clientPaidCfa: paidCfa,
      clientPaymentStatus: payStatus,
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="max-w-lg w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white m-0">
            {dict.edit} · {tx.refCode}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
              {dict.client}
            </label>
            <input
              required
              value={client}
              onChange={(e) => setClient(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
              {dict.phone}
            </label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
              {dict.benef}
            </label>
            <input
              value={benef}
              onChange={(e) => setBenef(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
              {dict.way}
            </label>
            <input
              value={way}
              onChange={(e) => setWay(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
              {dict.benefAccount}
            </label>
            <input
              value={benefAccount}
              onChange={(e) => setBenefAccount(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
            />
          </div>
          {isReverse ? (
            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                {SYMBOLS[tx.cur]} → CFA
              </label>
              <div className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 text-sm tabular-nums flex items-center text-slate-700 dark:text-slate-200">
                {formatFx(tx.recv, tx.cur, lang)} → {formatCfa(tx.sent, lang)}
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                {dict.paidNowCfa} (max {formatCfa(tx.paid, lang)})
              </label>
              <input
                inputMode="decimal"
                value={clientPaid}
                onChange={(e) => setClientPaid(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
              />
            </div>
          )}
          <div>
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
              {dict.status}
            </label>
            <select
              value={status}
              onChange={(e) =>
                setStatus(e.target.value === 'paye' ? 'paye' : 'attente')
              }
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            >
              <option value="attente">{dict.wait}</option>
              <option value="paye">{dict.paid}</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
              {dict.note}
            </label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium cursor-pointer"
          >
            {dict.cancel}
          </button>
          <button
            type="submit"
            className="min-h-[42px] px-4 rounded-xl bg-[#2347d6] text-white text-sm font-semibold cursor-pointer"
          >
            {dict.save}
          </button>
        </div>
      </form>
    </div>
  );
}
