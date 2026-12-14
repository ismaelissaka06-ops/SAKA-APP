import { getLocale, SYMBOLS, TEXTS } from './i18n';
import type {
  CalcMode,
  CalcResult,
  ClientPaymentStatus,
  CurrencyCode,
  Expense,
  ExpenseCategory,
  HackachTransfer,
  LangCode,
  LegacyBackupParsed,
  PayoutStatus,
  RateMode,
  Transaction,
  TransferDirection,
  WorkspaceSettings,
} from '../types/saka';

export function parseNum(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const cleaned = String(val ?? '')
    .replace(/[\s\u00a0\u202f]/g, '')
    .replace(',', '.');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

export function sanitizeId(raw: unknown, prefix: string): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_');
  if (cleaned.length >= 1 && cleaned.length <= 120) {
    return cleaned;
  }
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function generateId(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function generateRefCode(existingCount: number): string {
  const num = existingCount + 1;
  const pad = String(num).padStart(3, '0');
  const d = new Date();
  const ym = `${String(d.getFullYear()).slice(-2)}${String(d.getMonth() + 1).padStart(2, '0')}`;
  return `SAKA-${ym}-${pad}`;
}

export function normalizeCurrency(raw: unknown): CurrencyCode {
  if (raw === 'USD' || raw === 'EUR' || raw === 'USDT' || raw === 'TRY') {
    return raw;
  }
  return 'TRY';
}

export function formatCfa(n: number, lang: LangCode): string {
  return `${Math.round(n).toLocaleString(getLocale(lang))} CFA`;
}

export function formatFx(n: number, cur: CurrencyCode, lang: LangCode): string {
  return `${n.toLocaleString(getLocale(lang), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ${SYMBOLS[cur]}`;
}

export function formatRate(n: number, lang: LangCode): string {
  return n.toLocaleString(getLocale(lang), { maximumFractionDigits: 4 });
}

export function formatDateTime(iso: string, lang: LangCode): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(getLocale(lang), {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

export function latestHackach(
  hackach: HackachTransfer[],
  cur: CurrencyCode
): HackachTransfer | undefined {
  return hackach
    .filter((h) => h.cur === cur)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
}

export function latestRateOf(hackach: HackachTransfer[], cur: CurrencyCode): number {
  const latest = latestHackach(hackach, cur);
  return latest && latest.amt > 0 ? latest.cfa / latest.amt : 0;
}

export function weightedRateOf(hackach: HackachTransfer[], cur: CurrencyCode): number {
  const batches = hackach.filter((h) => h.cur === cur && h.amt > 0 && h.cfa > 0);
  if (!batches.length) return 0;
  const totalCfa = batches.reduce((s, h) => s + h.cfa, 0);
  const totalAmt = batches.reduce((s, h) => s + h.amt, 0);
  return totalAmt > 0 ? totalCfa / totalAmt : 0;
}

export function getRateMode(settings: WorkspaceSettings, cur: CurrencyCode): RateMode {
  if (cur === 'USD') return settings.rateModeUsd || 'auto';
  if (cur === 'EUR') return settings.rateModeEur || 'auto';
  if (cur === 'USDT') return settings.rateModeUsdt || 'auto';
  return settings.rateModeTry || 'auto';
}

export function getManualRate(settings: WorkspaceSettings, cur: CurrencyCode): number {
  if (cur === 'USD') return parseNum(settings.manualRateUsd);
  if (cur === 'EUR') return parseNum(settings.manualRateEur);
  if (cur === 'USDT') return parseNum(settings.manualRateUsdt);
  return parseNum(settings.manualRateTry);
}

export function getStockOffset(settings: WorkspaceSettings, cur: CurrencyCode): number {
  if (cur === 'USD') return parseNum(settings.stockOffsetUsd);
  if (cur === 'EUR') return parseNum(settings.stockOffsetEur);
  if (cur === 'USDT') return parseNum(settings.stockOffsetUsdt);
  return parseNum(settings.stockOffsetTry);
}

export function getInboundRate(settings: WorkspaceSettings, cur: CurrencyCode): number {
  if (cur === 'USD') return parseNum(settings.inRateUsd);
  if (cur === 'EUR') return parseNum(settings.inRateEur);
  if (cur === 'USDT') return parseNum(settings.inRateUsdt);
  return parseNum(settings.inRateTry);
}

export function getEffectiveRate(
  hackach: HackachTransfer[],
  settings: WorkspaceSettings,
  cur: CurrencyCode,
  rateSource: 'latest' | 'weighted' = 'latest',
  direction: TransferDirection = 'cfa_to_fx'
): number {
  if (direction === 'fx_to_cfa') {
    return getInboundRate(settings, cur);
  }
  if (getRateMode(settings, cur) === 'manual') {
    const manual = getManualRate(settings, cur);
    if (manual > 0) return manual;
  }
  return rateSource === 'weighted'
    ? weightedRateOf(hackach, cur) || latestRateOf(hackach, cur)
    : latestRateOf(hackach, cur);
}

export function stockOf(
  hackach: HackachTransfer[],
  transactions: Transaction[],
  cur: CurrencyCode
): number {
  const bought = hackach
    .filter((h) => h.cur === cur)
    .reduce((s, h) => s + parseNum(h.amt), 0);
  const deltaTx = transactions
    .filter((t) => t.cur === cur)
    .reduce(
      (s, t) => s + (t.direction === 'fx_to_cfa' ? parseNum(t.recv) : -parseNum(t.recv)),
      0
    );
  return bought + deltaTx;
}

export function getEffectiveStock(
  hackach: HackachTransfer[],
  transactions: Transaction[],
  settings: WorkspaceSettings,
  cur: CurrencyCode
): number {
  return stockOf(hackach, transactions, cur) + getStockOffset(settings, cur);
}

export function cashCfa(
  fundCfa: number,
  transactions: Transaction[],
  hackach: HackachTransfer[],
  expenses: Expense[]
): number {
  const deltaTx = transactions.reduce(
    (s, t) =>
      s +
      (t.direction === 'fx_to_cfa'
        ? -parseNum(t.sent)
        : parseNum(t.clientPaidCfa ?? t.paid)),
    0
  );
  const sentToHackach = hackach.reduce((s, h) => s + parseNum(h.cfa), 0);
  const spent = expenses.reduce((s, e) => s + parseNum(e.amountCfa), 0);
  return parseNum(fundCfa) + deltaTx - sentToHackach - spent;
}

export function computeTransfer(params: {
  direction?: TransferDirection;
  cur: CurrencyCode;
  mode: CalcMode;
  amount: number;
  feePct: number;
  rate: number;
}): CalcResult {
  const { direction = 'cfa_to_fx', cur, mode, amount, feePct, rate } = params;
  if (!rate || rate <= 0) {
    return { err: 'needRate', direction, cur, feePct, rate: 0, paid: 0, fee: 0, sent: 0, recv: 0, gain: 0 };
  }
  if (!Number.isFinite(feePct) || feePct < 0 || feePct >= 100) {
    return { err: 'badFee', direction, cur, feePct, rate, paid: 0, fee: 0, sent: 0, recv: 0, gain: 0 };
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return { err: 'typeAmt', direction, cur, feePct, rate, paid: 0, fee: 0, sent: 0, recv: 0, gain: 0 };
  }

  const p = feePct / 100;
  let paid: number;
  let fee: number;
  let sent: number;
  let recv: number;

  if (direction === 'fx_to_cfa') {
    if (mode === 'recoit') {
      sent = Math.round(amount);
      paid = Math.round(sent / (1 - p));
      fee = paid - sent;
      recv = Math.round((paid / rate) * 100) / 100;
    } else {
      recv = Math.round(amount * 100) / 100;
      paid = Math.round(recv * rate);
      fee = Math.round(paid * p);
      sent = paid - fee;
    }
  } else if (mode === 'recoit') {
    recv = Math.round(amount * 100) / 100;
    sent = Math.round(recv * rate);
    paid = Math.round(sent / (1 - p));
    fee = paid - sent;
  } else {
    paid = Math.round(amount);
    fee = Math.round(paid * p);
    sent = paid - fee;
    recv = Math.floor((sent / rate) * 100) / 100;
  }

  return {
    direction,
    cur,
    feePct,
    rate,
    paid,
    fee,
    sent,
    recv,
    gain: fee,
  };
}

export function buildReceiptText(
  tx: {
    refCode?: string;
    date: string;
    direction?: TransferDirection;
    client?: string;
    benef?: string;
    way?: string;
    benefAccount?: string;
    paid: number;
    clientPaidCfa?: number;
    feePct: number;
    fee: number;
    sent: number;
    rate: number;
    cur: CurrencyCode;
    recv: number;
    status?: PayoutStatus;
  },
  lang: LangCode
): string {
  const dict = TEXTS[lang];
  const isReverse = tx.direction === 'fx_to_cfa';
  const paid = parseNum(tx.paid);
  const collected = tx.clientPaidCfa !== undefined ? parseNum(tx.clientPaidCfa) : paid;
  const due = isReverse ? 0 : Math.max(0, paid - collected);

  return [
    dict.rec,
    tx.refCode ? `${dict.recRef} : ${tx.refCode}` : '',
    `${dict.date} : ${formatDateTime(tx.date, lang)}`,
    tx.client?.trim() ? `${dict.client} : ${tx.client.trim()}` : '',
    tx.benef?.trim() ? `${dict.benef} : ${tx.benef.trim()}` : '',
    tx.way?.trim()
      ? `${dict.recWay} : ${tx.way.trim()}${tx.benefAccount?.trim() ? ` (${tx.benefAccount.trim()})` : ''}`
      : '',
    isReverse
      ? `${dict.clientSends} : ${formatFx(tx.recv, tx.cur, lang)}`
      : `${dict.recTotal} : ${formatCfa(paid, lang)}`,
    due > 0 ? `${dict.recCollected} : ${formatCfa(collected, lang)}` : '',
    due > 0 ? `${dict.recDue} : ${formatCfa(due, lang)}` : '',
    isReverse ? `${dict.grossValueCfa} : ${formatCfa(paid, lang)}` : '',
    `${dict.recFee} (${tx.feePct.toLocaleString(getLocale(lang))} %) : ${formatCfa(tx.fee, lang)}`,
    !isReverse ? `${dict.recSent} : ${formatCfa(tx.sent, lang)}` : '',
    `${dict.rateIs} : 1 ${SYMBOLS[tx.cur]} = ${formatRate(tx.rate, lang)} CFA`,
    isReverse
      ? `${dict.recGets} : ${formatCfa(tx.sent, lang)}`
      : `${dict.recGets} : ${formatFx(tx.recv, tx.cur, lang)}`,
    tx.status ? `${dict.status} : ${tx.status === 'paye' ? dict.paid : dict.wait}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildWhatsAppUrl(phone: string, text: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  const encoded = encodeURIComponent(text);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function downloadPngReceipt(
  tx: {
    refCode: string;
    date: string;
    direction?: TransferDirection;
    client: string;
    benef: string;
    way: string;
    benefAccount: string;
    paid: number;
    clientPaidCfa: number;
    feePct: number;
    fee: number;
    sent: number;
    rate: number;
    cur: CurrencyCode;
    recv: number;
    status: PayoutStatus;
  },
  lang: LangCode
): void {
  const dict = TEXTS[lang];
  const isReverse = tx.direction === 'fx_to_cfa';
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 1120;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#0b0d19';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const grad = ctx.createLinearGradient(0, 0, canvas.width, 230);
  grad.addColorStop(0, '#c4123e');
  grad.addColorStop(1, '#2347d6');
  ctx.fillStyle = grad;
  ctx.fillRect(40, 40, canvas.width - 80, 190);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 46px sans-serif';
  ctx.fillText('SAKA', 78, 120);
  ctx.font = '500 22px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.fillText(dict.rec, 78, 165);
  ctx.textAlign = 'right';
  ctx.font = '600 24px monospace';
  ctx.fillText(tx.refCode, canvas.width - 78, 120);
  ctx.font = '400 20px sans-serif';
  ctx.fillText(formatDateTime(tx.date, lang), canvas.width - 78, 165);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#151829';
  ctx.fillRect(40, 230, canvas.width - 80, 850);

  ctx.fillStyle = '#9ba2c0';
  ctx.font = '600 20px sans-serif';
  ctx.fillText(dict.gets, 78, 300);

  ctx.fillStyle = '#86a0ff';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText(
    isReverse ? formatCfa(tx.sent, lang) : formatFx(tx.recv, tx.cur, lang),
    78,
    376
  );

  ctx.fillStyle = '#9ba2c0';
  ctx.font = '500 22px sans-serif';
  ctx.fillText(
    `${dict.rateIs} : 1 ${SYMBOLS[tx.cur]} = ${formatRate(tx.rate, lang)} CFA`,
    78,
    420
  );

  const due = isReverse ? 0 : Math.max(0, tx.paid - tx.clientPaidCfa);
  const rows: Array<[string, string, string?]> = [
    [dict.client, tx.client || '—'],
    [dict.benef, tx.benef || '—'],
    [
      dict.recWay,
      [tx.way, tx.benefAccount].filter(Boolean).join(' · ') || '—',
    ],
    [
      isReverse ? dict.clientSends : dict.recTotal,
      isReverse ? formatFx(tx.recv, tx.cur, lang) : formatCfa(tx.paid, lang),
    ],
    ...(due > 0
      ? ([
          [dict.recCollected, formatCfa(tx.clientPaidCfa, lang)],
          [dict.recDue, formatCfa(due, lang), '#ff6b85'],
        ] as Array<[string, string, string?]>)
      : []),
    [`${dict.recFee} (${tx.feePct}%)`, formatCfa(tx.fee, lang), '#ffa65a'],
    [isReverse ? dict.grossValueCfa : dict.recSent, formatCfa(isReverse ? tx.paid : tx.sent, lang)],
    [
      dict.status,
      tx.status === 'paye' ? dict.paid : dict.wait,
      tx.status === 'paye' ? '#4bd896' : '#ffa65a',
    ],
  ];

  let y = 490;
  for (const [label, value, color] of rows) {
    ctx.strokeStyle = '#272b48';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(78, y - 34);
    ctx.lineTo(canvas.width - 78, y - 34);
    ctx.stroke();

    ctx.fillStyle = '#9ba2c0';
    ctx.font = '500 22px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(label, 78, y);

    ctx.fillStyle = color || '#eceefa';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(value, canvas.width - 78, y);
    y += 66;
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#5d6380';
  ctx.font = '500 18px sans-serif';
  ctx.fillText(`SAKA · ${dict.sub}`, canvas.width / 2, 1045);

  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = `${tx.refCode || 'saka-recu'}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function parseSakaBackup(rawJson: string): LegacyBackupParsed {
  const parsed = JSON.parse(rawJson) as Record<string, unknown>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid backup object');
  }

  const rawS = (parsed.S ?? parsed.settings ?? {}) as Record<string, unknown>;
  const rawTX = Array.isArray(parsed.TX)
    ? parsed.TX
    : Array.isArray(parsed.transactions)
      ? parsed.transactions
      : null;
  const rawHK = Array.isArray(parsed.HK)
    ? parsed.HK
    : Array.isArray(parsed.hackach)
      ? parsed.hackach
      : null;

  if (!rawTX || !rawHK) {
    throw new Error('Missing TX or HK arrays');
  }

  const hackach = rawHK
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((h, idx) => {
      const cfa = parseNum(h.cfa);
      const amt = parseNum(h.amt);
      return {
        id: sanitizeId(h.id, `himp${idx}_`),
        date: typeof h.date === 'string' && h.date ? h.date.slice(0, 64) : new Date().toISOString(),
        cur: normalizeCurrency(h.cur),
        cfa: cfa > 0 ? cfa : 1,
        amt: amt > 0 ? amt : 1,
        note: typeof h.note === 'string' ? h.note.slice(0, 300) : '',
      };
    });

  const transactions = rawTX
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((x, idx) => {
      const paid = Math.max(0, Math.round(parseNum(x.paid)));
      const fee = Math.max(0, Math.round(parseNum(x.fee)));
      const sent = Math.max(0, Math.round(parseNum(x.sent) || paid - fee));
      const rate = parseNum(x.rate) > 0 ? parseNum(x.rate) : 1;
      const recv = Math.max(0, parseNum(x.recv));
      const feePct = parseNum(x.feePct) >= 0 && parseNum(x.feePct) < 100 ? parseNum(x.feePct) : 2.5;
      const clientPaidCfa =
        x.clientPaidCfa !== undefined ? Math.max(0, Math.round(parseNum(x.clientPaidCfa))) : paid;
      let clientPaymentStatus: ClientPaymentStatus = 'encaisse';
      if (x.clientPaymentStatus === 'credit' || x.clientPaymentStatus === 'partiel' || x.clientPaymentStatus === 'encaisse') {
        clientPaymentStatus = x.clientPaymentStatus;
      } else if (clientPaidCfa <= 0 && paid > 0) {
        clientPaymentStatus = 'credit';
      } else if (clientPaidCfa < paid) {
        clientPaymentStatus = 'partiel';
      }
      const status: PayoutStatus = x.status === 'paye' ? 'paye' : 'attente';
      const mode: CalcMode = x.mode === 'recoit' ? 'recoit' : 'depot';

      return {
        id: sanitizeId(x.id, `timp${idx}_`),
        refCode:
          typeof x.refCode === 'string' && x.refCode.trim()
            ? x.refCode.trim().slice(0, 32)
            : `SAKA-IMP-${String(idx + 1).padStart(3, '0')}`,
        date: typeof x.date === 'string' && x.date ? x.date.slice(0, 64) : new Date().toISOString(),
        direction: x.direction === 'fx_to_cfa' ? ('fx_to_cfa' as TransferDirection) : ('cfa_to_fx' as TransferDirection),
        cur: normalizeCurrency(x.cur),
        mode,
        client:
          typeof x.client === 'string' && x.client.trim()
            ? x.client.trim().slice(0, 120)
            : 'Client',
        phone: typeof x.phone === 'string' ? x.phone.trim().slice(0, 40) : '',
        benef: typeof x.benef === 'string' ? x.benef.trim().slice(0, 120) : '',
        way: typeof x.way === 'string' ? x.way.trim().slice(0, 80) : '',
        benefAccount: typeof x.benefAccount === 'string' ? x.benefAccount.trim().slice(0, 120) : '',
        note: typeof x.note === 'string' ? x.note.trim().slice(0, 300) : '',
        paid,
        clientPaidCfa,
        clientPaymentStatus,
        fee,
        feePct,
        sent,
        rate,
        recv,
        gain: parseNum(x.gain) || fee,
        status,
      };
    });

  const rawClients = Array.isArray(parsed.clients) ? parsed.clients : [];
  const clients = rawClients
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((c, idx) => ({
      id: sanitizeId(c.id, `cimp${idx}_`),
      name: typeof c.name === 'string' && c.name.trim() ? c.name.trim().slice(0, 120) : 'Client',
      phone: typeof c.phone === 'string' ? c.phone.trim().slice(0, 40) : '',
      defaultBenef: typeof c.defaultBenef === 'string' ? c.defaultBenef.trim().slice(0, 120) : '',
      defaultWay: typeof c.defaultWay === 'string' ? c.defaultWay.trim().slice(0, 80) : '',
      defaultBenefAccount:
        typeof c.defaultBenefAccount === 'string' ? c.defaultBenefAccount.trim().slice(0, 120) : '',
      notes: typeof c.notes === 'string' ? c.notes.trim().slice(0, 300) : '',
    }));

  const rawExpenses = Array.isArray(parsed.expenses) ? parsed.expenses : [];
  const expenses = rawExpenses
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((e, idx) => ({
      id: sanitizeId(e.id, `eimp${idx}_`),
      date: typeof e.date === 'string' && e.date ? e.date.slice(0, 64) : new Date().toISOString(),
      label: typeof e.label === 'string' && e.label.trim() ? e.label.trim().slice(0, 160) : 'Dépense',
      category: (
        e.category === 'banque' || e.category === 'mobile_money' || e.category === 'autre'
          ? e.category
          : 'frais_transfert'
      ) as ExpenseCategory,
      amountCfa: Math.max(1, Math.round(parseNum(e.amountCfa))),
    }));

  const feePct = parseNum(rawS.fee ?? rawS.feePct);
  const fundCfa = parseNum(rawS.fund ?? rawS.fundCfa);

  return {
    version: typeof parsed.v === 'number' ? parsed.v : 1,
    exportedAt: typeof parsed.date === 'string' ? parsed.date : undefined,
    settings: {
      feePct: feePct >= 0 && feePct < 100 ? feePct : 2.5,
      fundCfa,
      currencies: Array.isArray(rawS.currencies)
        ? rawS.currencies.map(normalizeCurrency)
        : undefined,
    },
    hackach,
    transactions,
    clients,
    expenses,
  };
}

export function buildExportPayload(params: {
  settings: WorkspaceSettings;
  hackach: HackachTransfer[];
  transactions: Transaction[];
  clients: Array<{
    id: string;
    name: string;
    phone: string;
    defaultBenef: string;
    defaultWay: string;
    defaultBenefAccount: string;
    notes: string;
  }>;
  expenses: Expense[];
}): string {
  const { settings, hackach, transactions, clients, expenses } = params;
  return JSON.stringify(
    {
      app: 'SAKA',
      v: 2,
      date: new Date().toISOString(),
      S: {
        fee: settings.feePct,
        fund: settings.fundCfa,
        currencies: settings.currencies,
      },
      HK: hackach,
      TX: transactions,
      clients,
      expenses,
    },
    null,
    2
  );
}
