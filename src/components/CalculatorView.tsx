import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Maximize2,
  MessageCircle,
  Pencil,
  X,
} from 'lucide-react';
import { useSaka } from '../context/SakaContext';
import { getLocale, SYMBOLS, TEXTS } from '../lib/i18n';
import {
  buildReceiptText,
  buildWhatsAppUrl,
  computeTransfer,
  downloadPngReceipt,
  formatCfa,
  formatDateTime,
  formatFx,
  formatRate,
  getEffectiveRate,
  getEffectiveStock,
  getRateMode,
  parseNum,
} from '../lib/sakaMath';
import type {
  ClientPaymentStatus,
  CurrencyCode,
  PayoutStatus,
  TransferDirection,
  WorkspaceSettings,
} from '../types/saka';
import { SakaAnimatedBrand } from './TopBar';

function quickRatePatch(
  cur: CurrencyCode,
  direction: TransferDirection,
  rate: number
): Partial<WorkspaceSettings> {
  if (direction === 'fx_to_cfa') {
    if (cur === 'USD') return { inRateUsd: rate };
    if (cur === 'EUR') return { inRateEur: rate };
    if (cur === 'USDT') return { inRateUsdt: rate };
    return { inRateTry: rate };
  }
  if (cur === 'USD') return { rateModeUsd: 'manual', manualRateUsd: rate };
  if (cur === 'EUR') return { rateModeEur: 'manual', manualRateEur: rate };
  if (cur === 'USDT') return { rateModeUsdt: 'manual', manualRateUsdt: rate };
  return { rateModeTry: 'manual', manualRateTry: rate };
}

export function CalculatorView() {
  const {
    lang,
    settings,
    hackach,
    transactions,
    clients,
    calc,
    setCalc,
    updateSettings,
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
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [screenModalOpen, setScreenModalOpen] = useState(false);

  const [quickRateEditing, setQuickRateEditing] = useState(false);
  const [quickRateInput, setQuickRateInput] = useState('');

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

  const direction: TransferDirection = calc.direction || 'cfa_to_fx';
  const isReverse = direction === 'fx_to_cfa';
  const rateMode = getRateMode(settings, calc.cur);

  const effectiveRate = useMemo(
    () => getEffectiveRate(hackach, settings, calc.cur, calc.rateMode, direction),
    [hackach, settings, calc.cur, calc.rateMode, direction]
  );

  useEffect(() => {
    setQuickRateEditing(false);
    setQuickRateInput('');
  }, [calc.cur, direction]);

  const effectiveFeePct = useMemo(() => {
    if (calc.feeOverride.trim() !== '') {
      return parseNum(calc.feeOverride);
    }
    return settings.feePct;
  }, [calc.feeOverride, settings.feePct]);

  const result = useMemo(
    () =>
      computeTransfer({
        direction,
        cur: calc.cur,
        mode: calc.mode,
        amount: calc.amount,
        feePct: effectiveFeePct,
        rate: effectiveRate,
      }),
    [direction, calc.cur, calc.mode, calc.amount, effectiveFeePct, effectiveRate]
  );

  const currentStock = getEffectiveStock(hackach, transactions, settings, calc.cur);
  const sym = SYMBOLS[calc.cur];
  const locale = getLocale(lang);

  const clientPaidCfa = useMemo(() => {
    if (result.err) return 0;
    if (isReverse) return result.paid;
    if (calc.clientPaymentStatus === 'encaisse') return result.paid;
    if (calc.clientPaymentStatus === 'credit') return 0;
    return Math.min(result.paid, Math.max(0, Math.round(parseNum(calc.clientPaidCfaInput))));
  }, [isReverse, calc.clientPaymentStatus, calc.clientPaidCfaInput, result]);

  const remainingDue = isReverse ? 0 : Math.max(0, result.paid - clientPaidCfa);

  const hasActiveAdvanced =
    calc.feeOverride.trim() !== '' ||
    (!isReverse && calc.clientPaymentStatus !== 'encaisse') ||
    (!isReverse && calc.rateMode === 'weighted');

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
    if (isReverse) {
      if (calc.mode === 'recoit') {
        return [50000, 100000, 250000, 500000];
      }
      if (calc.cur === 'TRY') return [1000, 5000, 10000, 20000];
      return [100, 250, 500, 1000];
    }
    if (calc.mode === 'depot') {
      return [50000, 100000, 250000, 500000, 1000000];
    }
    if (calc.cur === 'TRY') return [1000, 5000, 10000, 20000];
    return [100, 250, 500, 1000];
  }, [isReverse, calc.mode, calc.cur]);

  const handleDirectionChange = (nextDir: TransferDirection) => {
    if (nextDir === direction) return;
    setCalc((prev) => {
      let nextAmount = prev.amount;
      if (nextDir === 'fx_to_cfa') {
        nextAmount = prev.mode === 'depot' ? (prev.cur === 'TRY' ? 5000 : 200) : 100000;
      } else {
        nextAmount = prev.mode === 'depot' ? 100000 : prev.cur === 'TRY' ? 5000 : 250;
      }
      return {
        ...prev,
        direction: nextDir,
        amount: nextAmount,
      };
    });
  };

  const handleSaveQuickRate = async () => {
    const val = parseNum(quickRateInput);
    if (val <= 0) return;
    await updateSettings(quickRatePatch(calc.cur, direction, val));
    setQuickRateEditing(false);
  };

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (result.err) {
      const errMsg =
        result.err === 'needRate' && isReverse ? dict.needInRate : dict[result.err];
      showFlash(errMsg, true);
      return;
    }
    if (!clientName.trim()) return;

    const saved = await addTransaction({
      date: new Date().toISOString(),
      direction,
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
      clientPaymentStatus: isReverse ? 'encaisse' : calc.clientPaymentStatus,
      fee: result.fee,
      feePct: result.feePct,
      sent: result.sent,
      rate: result.rate,
      recv: result.recv,
      gain: result.gain,
      status: payoutNow,
    });

    setLastSavedRef(saved.refCode);
    showFlash(
      dict.saved(
        saved.refCode,
        isReverse ? formatFx(saved.recv, saved.cur, lang) : formatCfa(saved.paid, lang)
      )
    );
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
    direction,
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
      const errMsg =
        result.err === 'needRate' && isReverse ? dict.needInRate : dict[result.err];
      showFlash(errMsg, true);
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
      const errMsg =
        result.err === 'needRate' && isReverse ? dict.needInRate : dict[result.err];
      showFlash(errMsg, true);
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
      const errMsg =
        result.err === 'needRate' && isReverse ? dict.needInRate : dict[result.err];
      showFlash(errMsg, true);
      return;
    }
    downloadPngReceipt(currentReceiptData(), lang);
  };

  const quoteTimestamp = formatDateTime(new Date().toISOString(), lang);
  const clientSendDisplay = isReverse
    ? formatFx(result.recv, result.cur, lang)
    : formatCfa(result.paid, lang);
  const recipientGetDisplay = isReverse
    ? formatCfa(result.sent, lang)
    : formatFx(result.recv, result.cur, lang);

  const amountLabel = isReverse
    ? calc.mode === 'depot'
      ? `${dict.amtDepotFx} (${sym})`
      : dict.amtRecoitCfa
    : calc.mode === 'depot'
      ? dict.amtDepot
      : `${dict.amtRecoit} (${sym})`;

  const errText = result.err
    ? result.err === 'needRate' && isReverse
      ? dict.needInRate
      : dict[result.err]
    : '';

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Calculation Controls */}
        <div className="lg:col-span-5 space-y-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm p-4 sm:p-5 shadow-sm">
          {/* Direction Selector */}
          <div>
            <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              {dict.transferDir}
            </span>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-950 p-1 border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => handleDirectionChange('cfa_to_fx')}
                className={`min-h-[42px] px-2.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  !isReverse
                    ? 'bg-[#c4123e] text-white shadow-xs'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800'
                }`}
              >
                {dict.dirCfaToFx(sym, calc.cur)}
              </button>
              <button
                type="button"
                onClick={() => handleDirectionChange('fx_to_cfa')}
                className={`min-h-[42px] px-2.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  isReverse
                    ? 'bg-[#2347d6] text-white shadow-xs'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800'
                }`}
              >
                {dict.dirFxToCfa(sym, calc.cur)}
              </button>
            </div>
          </div>

          {/* Currency Selector */}
          <div>
            <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              {isReverse ? dict.srcCur : dict.recvCur}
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
                          prev.direction === 'fx_to_cfa'
                            ? prev.mode === 'depot'
                              ? c === 'TRY'
                                ? 5000
                                : 200
                              : prev.amount
                            : prev.mode === 'recoit'
                              ? c === 'TRY'
                                ? 5000
                                : 250
                              : prev.amount,
                      }))
                    }
                    className={`min-h-[42px] px-2 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#2347d6] text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800'
                    }`}
                  >
                    {SYMBOLS[c]} {c}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Rate Quick Bar (especially useful for separate FX -> CFA rate) */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              <span className="font-medium">
                {isReverse ? dict.inRateLabel : dict.hkRate} :{' '}
              </span>
              <strong
                className={
                  effectiveRate > 0
                    ? 'text-slate-900 dark:text-white'
                    : 'text-rose-600 dark:text-rose-400'
                }
              >
                {effectiveRate > 0
                  ? `1 ${sym} = ${formatRate(effectiveRate, lang)} CFA`
                  : dict.noRate}
              </strong>
            </div>

            {quickRateEditing ? (
              <div className="flex items-center gap-1.5">
                <input
                  inputMode="decimal"
                  value={quickRateInput}
                  onChange={(e) => setQuickRateInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleSaveQuickRate();
                    }
                  }}
                  placeholder={effectiveRate > 0 ? String(effectiveRate).replace('.', ',') : '11,5'}
                  autoFocus
                  className="w-24 min-h-[34px] px-2 rounded-lg border-2 border-[#2347d6] bg-white dark:bg-slate-900 text-xs font-bold tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => void handleSaveQuickRate()}
                  aria-label={dict.save}
                  className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg bg-[#2347d6] text-white cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setQuickRateEditing(false)}
                  aria-label={dict.cancel}
                  className="min-h-[34px] min-w-[30px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setQuickRateInput(
                    effectiveRate > 0 ? String(effectiveRate).replace('.', ',') : ''
                  );
                  setQuickRateEditing(true);
                }}
                className="min-h-[32px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 hover:border-[#2347d6] cursor-pointer"
              >
                <Pencil className="w-3 h-3" />
                <span>{dict.edit}</span>
              </button>
            )}
          </div>

          {/* Calculation Mode */}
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
                    amount:
                      prev.mode === 'depot'
                        ? prev.amount
                        : isReverse
                          ? prev.cur === 'TRY'
                            ? 5000
                            : 200
                          : 100000,
                  }))
                }
                className={`min-h-[44px] px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold leading-tight transition-colors cursor-pointer ${
                  calc.mode === 'depot'
                    ? 'bg-[#2347d6] text-white shadow-xs'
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
                        : isReverse
                          ? 100000
                          : prev.cur === 'TRY'
                            ? 5000
                            : 250,
                  }))
                }
                className={`min-h-[44px] px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold leading-tight transition-colors cursor-pointer ${
                  calc.mode === 'recoit'
                    ? 'bg-[#2347d6] text-white shadow-xs'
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
              {amountLabel}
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
              {quickPresets.map((val) => {
                const showFxUnit =
                  (isReverse && calc.mode === 'depot') ||
                  (!isReverse && calc.mode === 'recoit');
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setCalc((prev) => ({ ...prev, amount: val }))}
                    className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-blue-500 text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums cursor-pointer"
                  >
                    {val.toLocaleString(locale)}
                    {showFxUnit ? ` ${sym}` : ''}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Collapsible Advanced Options */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setAdvancedOpen((v) => !v)}
              className="w-full min-h-[40px] flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <span>{dict.advancedOpts}</span>
                {hasActiveAdvanced && (
                  <span className="w-2 h-2 rounded-full bg-[#2347d6]" aria-hidden="true" />
                )}
              </span>
              {advancedOpen ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>

            {advancedOpen && (
              <div className="mt-3 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                  {!isReverse && rateMode === 'auto' && (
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
                  )}
                </div>

                {!isReverse && (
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
                )}
              </div>
            )}
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed m-0">
            {isReverse
              ? calc.mode === 'depot'
                ? dict.fDepotFxToCfa(effectiveFeePct.toLocaleString(locale))
                : dict.fRecoitFxToCfa(effectiveFeePct.toLocaleString(locale))
              : calc.mode === 'depot'
                ? dict.fDepot(effectiveFeePct.toLocaleString(locale))
                : dict.fRecoit(effectiveFeePct.toLocaleString(locale))}
          </p>
        </div>

        {/* Right Column: Client Screenshot Card + Internal Breakdown + Save Form */}
        <div className="lg:col-span-7 space-y-4">
          {/* Client-Facing Screenshot Box */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm p-4 sm:p-5 shadow-sm">
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {dict.clientScreenTitle}
              </span>
              {!result.err && (
                <button
                  type="button"
                  onClick={() => setScreenModalOpen(true)}
                  className="min-h-[34px] px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>{dict.fullscreenScreen}</span>
                </button>
              )}
            </div>

            {/* Clean Screenshotable Card */}
            <div className="rounded-2xl overflow-hidden bg-gradient-to-br from-[#0e1428] via-[#131d3d] to-[#1e2d66] text-white p-5 sm:p-6 shadow-md">
              <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/10">
                <div className="flex items-center gap-2.5">
                  <div className="px-2 py-1 rounded-lg bg-white/95">
                    <SakaAnimatedBrand compact lightSurface />
                  </div>
                  <span className="text-xs text-white/80 font-medium">
                    {dict.clientScreenBadge}
                  </span>
                </div>
                <span className="text-[11px] text-white/65 tabular-nums">
                  {quoteTimestamp}
                </span>
              </div>

              {result.err ? (
                <div className="py-6 text-center text-sm text-rose-300 font-medium">
                  {errText}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-4">
                  <div className="rounded-xl bg-white/10 border border-white/10 p-4">
                    <div className="text-xs text-white/75 font-medium">
                      {dict.clientSends}
                    </div>
                    <div className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums mt-1 truncate">
                      {clientSendDisplay}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white text-slate-900 p-4">
                    <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                      <span>{dict.recipientGets}</span>
                      <ArrowDownUp className="w-3.5 h-3.5 text-[#2347d6]" />
                    </div>
                    <div className="font-display text-2xl sm:text-3xl font-bold text-[#2347d6] tabular-nums mt-1 truncate">
                      {recipientGetDisplay}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {!result.err && !isReverse && result.recv > currentStock && (
              <div className="mt-3 px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 text-xs sm:text-sm font-semibold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{dict.low(formatFx(currentStock, result.cur, lang))}</span>
              </div>
            )}

            {/* Internal Breakdown (Not part of client screenshot card) */}
            {!result.err && (
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-sm">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  {dict.internalDetails} · 1 {sym} = {formatRate(result.rate, lang)} CFA (
                  {isReverse
                    ? dict.inRateShort
                    : rateMode === 'manual'
                      ? dict.rateManual
                      : dict.rateAuto}
                  )
                </div>
                <div className="flex justify-between gap-3 py-1">
                  <span className="text-slate-600 dark:text-slate-400">
                    {dict.feeL(result.feePct.toLocaleString(locale))}
                  </span>
                  <span className="font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                    {formatCfa(result.fee, lang)}
                  </span>
                </div>
                <div className="flex justify-between gap-3 py-1">
                  <span className="text-slate-600 dark:text-slate-400">
                    {isReverse ? dict.grossValueCfa : dict.conv}
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                    {formatCfa(isReverse ? result.paid : result.sent, lang)}
                  </span>
                </div>
                {remainingDue > 0 && (
                  <div className="flex justify-between gap-3 py-1">
                    <span className="text-slate-600 dark:text-slate-400">{dict.remainingDue}</span>
                    <span className="font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                      {formatCfa(remainingDue, lang)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-3 py-1 font-semibold border-t border-dashed border-slate-200 dark:border-slate-800 pt-2">
                  <span className="text-slate-900 dark:text-white">{dict.gain}</span>
                  <span className="text-emerald-600 dark:text-emerald-400 text-base tabular-nums">
                    {formatCfa(result.gain, lang)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Save Transaction Form */}
          <form
            onSubmit={(e) => void handleSaveTx(e)}
            className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm p-5 sm:p-6 shadow-sm grid grid-cols-1 sm:grid-cols-2 gap-3"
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
                <option value="Wave" />
                <option value="Orange Money" />
                <option value="MTN Money" />
                <option value="IBAN" />
                <option value="Papara" />
                <option value="Cash" />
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
                placeholder={isReverse ? '+225 07...' : 'TR00...'}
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

      {/* Fullscreen / Clean Modal for Phone Screenshot */}
      {screenModalOpen && !result.err && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex flex-col items-center justify-center p-4 gap-5"
          onClick={() => setScreenModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl overflow-hidden bg-gradient-to-br from-[#0e1428] via-[#131d3d] to-[#1e2d66] text-white p-7 shadow-2xl border border-white/15 space-y-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/15">
              <div className="px-2.5 py-1 rounded-xl bg-white">
                <SakaAnimatedBrand lightSurface />
              </div>
              <div className="text-right">
                <div className="text-xs font-semibold text-white/90">
                  {dict.clientScreenBadge}
                </div>
                <div className="text-[11px] text-white/60 tabular-nums mt-0.5">
                  {quoteTimestamp}
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <div className="rounded-2xl bg-white/10 border border-white/15 p-5">
                <div className="text-xs font-medium text-white/80">
                  {dict.clientSends}
                </div>
                <div className="font-display text-3xl sm:text-4xl font-bold text-white tabular-nums mt-1.5">
                  {clientSendDisplay}
                </div>
              </div>

              <div className="rounded-2xl bg-white text-slate-900 p-5 shadow-lg">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                  <span>{dict.recipientGets}</span>
                  <ArrowDownUp className="w-4 h-4 text-[#2347d6]" />
                </div>
                <div className="font-display text-3xl sm:text-4xl font-bold text-[#2347d6] tabular-nums mt-1.5">
                  {recipientGetDisplay}
                </div>
              </div>
            </div>

            <div className="text-center text-xs text-white/65">
              SAKA · {dict.sub}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setScreenModalOpen(false)}
            className="min-h-[44px] px-5 rounded-full bg-white/15 hover:bg-white/25 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>{dict.exitFullscreen}</span>
          </button>
        </div>
      )}
    </>
  );
}
