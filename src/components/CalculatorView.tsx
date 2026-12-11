import React, { useEffect, useMemo, useState } from 'react';
import { Copy, Download, MessageCircle, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useSaka } from '../context/SakaContext';
import { getLocale, SYMBOLS, TEXTS } from '../lib/i18n';
import {
  buildReceiptText,
  buildWhatsAppUrl,
  computeTransfer,
  downloadPngReceipt,
  formatCfa,
  formatFx,
  formatRate,
  latestRateOf,
  parseNum,
  stockOf,
  weightedRateOf,
} from '../lib/sakaMath';
import type { ClientPaymentStatus, CurrencyCode, PayoutStatus } from '../types/saka';

export function CalculatorView() {
  const {
    lang,
    settings,
    hackach,
    transactions,
    clients,
    calc,
    setCalc,
    addTransaction,
    txDraftContact,
    clearTxDraftContact,
  } = useSaka();
  const dict = TEXTS[lang];

  const [clientName, setClientName] = useState('');
  const [phone, setPhone] = useState('');
  const [benef, setBenef] = useState('');
  const [way, setWay] = useState('');
  const [benefAccount, setBenefAccount] = useState('');
  const [note, setNote] = useState('');
  const [payoutNow, setPayoutNow] = useState<PayoutStatus>('attente');
  const [flash, setFlash] = useState<{ msg: string; bad?: boolean } | null>(null);
  const [fallbackCopyText, setFallbackCopyText] = useState<string | null>(null);
  const [lastSavedRef, setLastSavedRef] = useState<string>('SAKA-NEW');

  useEffect(() => {
    if (txDraftContact) {
      setClientName(txDraftContact.client);
      setPhone(txDraftContact.phone);
      setBenef(txDraftContact.benef);
      setWay(txDraftContact.way);
      setBenefAccount(txDraftContact.benefAccount);
      clearTxDraftContact();
    }
  }, [txDraftContact, clearTxDraftContact]);

  const activeCurrencies = settings.currencies.length
    ? settings.currencies
    : (['TRY', 'USD'] as CurrencyCode[]);

  const effectiveRate = useMemo(() => {
    return calc.rateMode === 'weighted'
      ? weightedRateOf(hackach, calc.cur) || latestRateOf(hackach, calc.cur)
      : latestRateOf(hackach, calc.cur);
  }, [hackach, calc.cur, calc.rateMode]);

  const effectiveFeePct = useMemo(() => {
    if (calc.feeOverride.trim() !== '') {
      return parseNum(calc.feeOverride);
    }
    return settings.feePct;
  }, [calc.feeOverride, settings.feePct]);

  const result = useMemo(
    () =>
      computeTransfer({
        cur: calc.cur,
        mode: calc.mode,
        amount: calc.amount,
        feePct: effectiveFeePct,
        rate: effectiveRate,
      }),
    [calc.cur, calc.mode, calc.amount, effectiveFeePct, effectiveRate]
  );

  const currentStock = stockOf(hackach, transactions, calc.cur);
  const sym = SYMBOLS[calc.cur];
  const locale = getLocale(lang);

  const clientPaidCfa = useMemo(() => {
    if (result.err) return 0;
    if (calc.clientPaymentStatus === 'encaisse') return result.paid;
    if (calc.clientPaymentStatus === 'credit') return 0;
    return Math.min(result.paid, Math.max(0, Math.round(parseNum(calc.clientPaidCfaInput))));
  }, [calc.clientPaymentStatus, calc.clientPaidCfaInput, result]);

  const remainingDue = Math.max(0, result.paid - clientPaidCfa);

  const matchingClients = useMemo(() => {
    const q = clientName.trim().toLowerCase();
    if (!q || q.length < 1) return [];
    return clients
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q)
      )
      .slice(0, 5);
  }, [clients, clientName]);

  const showFlash = (msg: string, bad = false) => {
    setFlash({ msg, bad });
    setTimeout(() => {
      setFlash((curr) => (curr?.msg === msg ? null : curr));
    }, 4500);
  };

  const quickPresets = useMemo(() => {
    if (calc.mode === 'depot') {
      return [50000, 100000, 250000, 500000, 1000000];
    }
    if (calc.cur === 'TRY') return [1000, 5000, 10000, 20000];
    return [100, 250, 500, 1000];
  }, [calc.mode, calc.cur]);

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (result.err) {
      showFlash(dict[result.err], true);
      return;
    }
    if (!clientName.trim()) return;

    const saved = await addTransaction({
      date: new Date().toISOString(),
      cur: result.cur,
      mode: calc.mode,
      client: clientName.trim(),
      phone: phone.trim(),
      benef: benef.trim(),
      way: way.trim(),
      benefAccount: benefAccount.trim(),
      note: note.trim(),
      paid: result.paid,
      clientPaidCfa,
      clientPaymentStatus: calc.clientPaymentStatus,
      fee: result.fee,
      feePct: result.feePct,
      sent: result.sent,
      rate: result.rate,
      recv: result.recv,
      gain: result.gain,
      status: payoutNow,
    });

    setLastSavedRef(saved.refCode);
    showFlash(dict.saved(saved.refCode, formatCfa(saved.paid, lang)));
    setClientName('');
    setPhone('');
    setBenef('');
    setWay('');
    setBenefAccount('');
    setNote('');
    setPayoutNow('attente');
    setCalc((prev) => ({
      ...prev,
      clientPaymentStatus: 'encaisse',
      clientPaidCfaInput: '',
    }));
  };

  const currentReceiptData = () => ({
    refCode: lastSavedRef,
    date: new Date().toISOString(),
    client: clientName.trim(),
    benef: benef.trim(),
    way: way.trim(),
    benefAccount: benefAccount.trim(),
    paid: result.paid,
    clientPaidCfa,
    feePct: result.feePct,
    fee: result.fee,
    sent: result.sent,
    rate: result.rate,
    cur: result.cur,
    recv: result.recv,
    status: payoutNow,
  });

  const handleCopyReceipt = async () => {
    if (result.err) {
      showFlash(dict[result.err], true);
      return;
    }
    const text = buildReceiptText(currentReceiptData(), lang);
    try {
      await navigator.clipboard.writeText(text);
      setFallbackCopyText(null);
      showFlash(dict.copied);
    } catch {
      setFallbackCopyText(text);
      showFlash(dict.blocked, true);
    }
  };

  const handleWhatsApp = () => {
    if (result.err) {
      showFlash(dict[result.err], true);
      return;
    }
    const text = buildReceiptText(currentReceiptData(), lang);
    const url = buildWhatsAppUrl(phone, text);
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleDownloadPng = () => {
    if (result.err) {
      showFlash(dict[result.err], true);
      return;
    }
    downloadPngReceipt(currentReceiptData(), lang);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Calculation Controls */}
      <div className="lg:col-span-5 space-y-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
        <div>
          <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
            {dict.recvCur}
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-950 p-1 border border-slate-200 dark:border-slate-800">
            {activeCurrencies.map((c) => {
              const active = calc.cur === c;
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() =>
                    setCalc((prev) => ({
                      ...prev,
                      cur: c,
                      amount:
                        prev.mode === 'recoit'
                          ? c === 'TRY'
                            ? 5000
                            : 250
                          : prev.amount,
                    }))
                  }
                  className={`min-h-[42px] px-2 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#2347d6] text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800'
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
            {dict.startFrom}
          </span>
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-950 p-1 border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() =>
                setCalc((prev) => ({
                  ...prev,
                  mode: 'depot',
                  amount: prev.mode === 'depot' ? prev.amount : 100000,
                }))
              }
              className={`min-h-[44px] px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold leading-tight transition-colors cursor-pointer ${
                calc.mode === 'depot'
                  ? 'bg-[#2347d6] text-white'
                  : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              {dict.mDepot}
            </button>
            <button
              type="button"
              onClick={() =>
                setCalc((prev) => ({
                  ...prev,
                  mode: 'recoit',
                  amount:
                    prev.mode === 'recoit'
                      ? prev.amount
                      : prev.cur === 'TRY'
                        ? 5000
                        : 250,
                }))
              }
              className={`min-h-[44px] px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold leading-tight transition-colors cursor-pointer ${
                calc.mode === 'recoit'
                  ? 'bg-[#2347d6] text-white'
                  : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              {dict.mRecoit}
            </button>
          </div>
        </div>

        <div>
          <label
            htmlFor="calcAmount"
            className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5"
          >
            {calc.mode === 'depot' ? dict.amtDepot : `${dict.amtRecoit} (${sym})`}
          </label>
          <input
            id="calcAmount"
            inputMode="decimal"
            value={calc.amount || ''}
            onChange={(e) =>
              setCalc((prev) => ({ ...prev, amount: parseNum(e.target.value) }))
            }
            className="w-full min-h-[60px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tabular-nums"
          />
          <div className="flex flex-wrap gap-1.5 mt-2.5">
            {quickPresets.map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => setCalc((prev) => ({ ...prev, amount: val }))}
                className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-blue-500 text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums cursor-pointer"
              >
                {val.toLocaleString(locale)}
                {calc.mode === 'depot' ? '' : ` ${sym}`}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label
              htmlFor="customFee"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              {dict.feeCustom}
            </label>
            <input
              id="customFee"
              inputMode="decimal"
              placeholder={`${settings.feePct} %`}
              value={calc.feeOverride}
              onChange={(e) =>
                setCalc((prev) => ({ ...prev, feeOverride: e.target.value }))
              }
              className="w-full min-h-[42px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
            />
          </div>
          <div>
            <label
              htmlFor="rateSource"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              {dict.rateSource}
            </label>
            <select
              id="rateSource"
              value={calc.rateMode}
              onChange={(e) =>
                setCalc((prev) => ({
                  ...prev,
                  rateMode: e.target.value === 'weighted' ? 'weighted' : 'latest',
                }))
              }
              className="w-full min-h-[42px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            >
              <option value="latest">{dict.rateLatest}</option>
              <option value="weighted">{dict.rateWeighted}</option>
            </select>
          </div>
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
            {dict.clientPayMode}
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['encaisse', dict.payFull],
                ['partiel', dict.payPartial],
                ['credit', dict.payCredit],
              ] as Array<[ClientPaymentStatus, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() =>
                  setCalc((prev) => ({
                    ...prev,
                    clientPaymentStatus: key,
                  }))
                }
                className={`min-h-[40px] px-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                  calc.clientPaymentStatus === key
                    ? 'border-[#2347d6] bg-blue-50 dark:bg-blue-950/60 text-[#2347d6] dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {calc.clientPaymentStatus === 'partiel' && (
            <div className="mt-2">
              <label
                htmlFor="partialPaid"
                className="block text-xs text-slate-500 dark:text-slate-400 mb-1"
              >
                {dict.paidNowCfa}
              </label>
              <input
                id="partialPaid"
                inputMode="decimal"
                value={calc.clientPaidCfaInput}
                onChange={(e) =>
                  setCalc((prev) => ({ ...prev, clientPaidCfaInput: e.target.value }))
                }
                placeholder="50000"
                className="w-full min-h-[42px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
              />
            </div>
          )}
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed m-0">
          {calc.mode === 'depot'
            ? dict.fDepot(effectiveFeePct.toLocaleString(locale))
            : dict.fRecoit(effectiveFeePct.toLocaleString(locale))}
        </p>
      </div>

      {/* Right Column: Live Ticket & Transaction Form */}
      <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="bg-slate-50 dark:bg-slate-950/70 p-5 sm:p-6 border-b border-dashed border-slate-200 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {dict.gets}
          </div>
          <div className="font-display text-3xl sm:text-5xl font-bold text-[#2347d6] dark:text-[#86a0ff] tabular-nums mt-1 truncate">
            {result.err ? '—' : formatFx(result.recv, result.cur, lang)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
            {result.err
              ? dict[result.err]
              : `${dict.hkRate} : 1 ${sym} = ${formatRate(result.rate, lang)} CFA`}
          </div>

          {!result.err && result.recv > currentStock && (
            <div className="mt-3 px-3 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 text-xs sm:text-sm font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{dict.low(formatFx(currentStock, result.cur, lang))}</span>
            </div>
          )}
        </div>

        {!result.err && (
          <div className="px-5 sm:px-6 py-2 divide-y divide-dashed divide-slate-200 dark:divide-slate-800 text-sm">
            <div className="py-2.5 flex justify-between gap-3">
              <span className="text-slate-600 dark:text-slate-400">{dict.pays}</span>
              <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                {formatCfa(result.paid, lang)}
              </span>
            </div>
            {remainingDue > 0 && (
              <div className="py-2.5 flex justify-between gap-3">
                <span className="text-slate-600 dark:text-slate-400">{dict.remainingDue}</span>
                <span className="font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                  {formatCfa(remainingDue, lang)}
                </span>
              </div>
            )}
            <div className="py-2.5 flex justify-between gap-3">
              <span className="text-slate-600 dark:text-slate-400">
                {dict.feeL(result.feePct.toLocaleString(locale))}
              </span>
              <span className="font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                {formatCfa(result.fee, lang)}
              </span>
            </div>
            <div className="py-2.5 flex justify-between gap-3">
              <span className="text-slate-600 dark:text-slate-400">{dict.conv}</span>
              <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                {formatCfa(result.sent, lang)}
              </span>
            </div>
            <div className="py-2.5 flex justify-between gap-3 font-semibold">
              <span className="text-slate-900 dark:text-white">{dict.gain}</span>
              <span className="text-emerald-600 dark:text-emerald-400 text-base tabular-nums">
                {formatCfa(result.gain, lang)}
              </span>
            </div>
          </div>
        )}

        <form
          onSubmit={(e) => void handleSaveTx(e)}
          className="p-5 sm:p-6 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <div className="relative">
            <label
              htmlFor="fClient"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              {dict.client} *
            </label>
            <input
              id="fClient"
              required
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              maxLength={120}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            {matchingClients.length > 0 &&
              matchingClients[0].name.toLowerCase() !== clientName.trim().toLowerCase() && (
                <div className="mt-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                  {matchingClients.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setClientName(c.name);
                        setPhone(c.phone || phone);
                        setBenef(c.defaultBenef || benef);
                        setWay(c.defaultWay || way);
                        setBenefAccount(c.defaultBenefAccount || benefAccount);
                      }}
                      className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 flex justify-between gap-2 cursor-pointer"
                    >
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {c.name}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 truncate">
                        {[c.phone, c.defaultBenef].filter(Boolean).join(' · ')}
                      </span>
                    </button>
                  ))}
                </div>
              )}
          </div>

          <div>
            <label
              htmlFor="fPhone"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              {dict.phone}
            </label>
            <input
              id="fPhone"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              maxLength={40}
              placeholder="+225 07..."
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="fBenef"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              {dict.benef}
            </label>
            <input
              id="fBenef"
              value={benef}
              onChange={(e) => setBenef(e.target.value)}
              maxLength={120}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="fWay"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              {dict.way}
            </label>
            <input
              id="fWay"
              list="saka-ways"
              value={way}
              onChange={(e) => setWay(e.target.value)}
              maxLength={80}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            <datalist id="saka-ways">
              <option value="IBAN" />
              <option value="Papara" />
              <option value="Cash" />
              <option value="Mobile money" />
              <option value="Ziraat" />
            </datalist>
          </div>

          <div>
            <label
              htmlFor="fBenefAcc"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              {dict.benefAccount}
            </label>
            <input
              id="fBenefAcc"
              value={benefAccount}
              onChange={(e) => setBenefAccount(e.target.value)}
              maxLength={120}
              placeholder="TR00..."
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
            />
          </div>

          <div>
            <label
              htmlFor="fStatusNow"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              {dict.status}
            </label>
            <select
              id="fStatusNow"
              value={payoutNow}
              onChange={(e) =>
                setPayoutNow(e.target.value === 'paye' ? 'paye' : 'attente')
              }
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            >
              <option value="attente">{dict.wait}</option>
              <option value="paye">{dict.paid}</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="fNote"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              {dict.note}
            </label>
            <input
              id="fNote"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={280}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div className="sm:col-span-2 flex flex-wrap gap-2 pt-1">
            <button
              type="submit"
              className="flex-1 min-w-[200px] min-h-[46px] px-4 rounded-xl bg-[#2347d6] hover:bg-[#1b3ab6] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{dict.saveTx}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyReceipt()}
              className="min-h-[46px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-4 h-4" />
              <span>{dict.copyRec}</span>
            </button>
            <button
              type="button"
              onClick={handleWhatsApp}
              className="min-h-[46px] px-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <MessageCircle className="w-4 h-4" />
              <span>{dict.sendWa}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPng}
              className="min-h-[46px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>PNG</span>
            </button>
          </div>

          {flash && (
            <p
              role="status"
              className={`sm:col-span-2 text-sm font-medium m-0 ${
                flash.bad
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {flash.msg}
            </p>
          )}

          {fallbackCopyText && (
            <textarea
              readOnly
              value={fallbackCopyText}
              className="sm:col-span-2 w-full min-h-[120px] p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs"
            />
          )}
        </form>
      </div>
    </div>
  );
}
