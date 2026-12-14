export type CurrencyCode = 'TRY' | 'USD' | 'EUR' | 'USDT';

export type TransferDirection = 'cfa_to_fx' | 'fx_to_cfa';

export type CalcMode = 'depot' | 'recoit';

export type PayoutStatus = 'attente' | 'paye';

export type ClientPaymentStatus = 'encaisse' | 'partiel' | 'credit';

export type ExpenseCategory = 'frais_transfert' | 'banque' | 'mobile_money' | 'autre';

export type LangCode = 'fr' | 'en';

export type TabKey = 'calc' | 'rates' | 'journal' | 'clients';

export type RateMode = 'auto' | 'manual';

export interface WorkspaceSettings {
  uid: string;
  email: string;
  displayName: string;
  feePct: number;
  fundCfa: number;
  currencies: CurrencyCode[];
  lowStockTry: number;
  lowStockUsd: number;
  lowStockEur: number;
  lowStockUsdt: number;
  rateModeTry: RateMode;
  rateModeUsd: RateMode;
  rateModeEur: RateMode;
  rateModeUsdt: RateMode;
  manualRateTry: number;
  manualRateUsd: number;
  manualRateEur: number;
  manualRateUsdt: number;
  stockOffsetTry: number;
  stockOffsetUsd: number;
  stockOffsetEur: number;
  stockOffsetUsdt: number;
  inRateTry: number;
  inRateUsd: number;
  inRateEur: number;
  inRateUsdt: number;
}

export interface HackachTransfer {
  id: string;
  ownerId: string;
  date: string;
  cur: CurrencyCode;
  cfa: number;
  amt: number;
  note: string;
}

export interface Transaction {
  id: string;
  ownerId: string;
  refCode: string;
  date: string;
  direction?: TransferDirection;
  cur: CurrencyCode;
  mode: CalcMode;
  client: string;
  phone: string;
  benef: string;
  way: string;
  benefAccount: string;
  note: string;
  paid: number;
  clientPaidCfa: number;
  clientPaymentStatus: ClientPaymentStatus;
  fee: number;
  feePct: number;
  sent: number;
  rate: number;
  recv: number;
  gain: number;
  status: PayoutStatus;
}

export interface ClientContact {
  id: string;
  ownerId: string;
  name: string;
  phone: string;
  defaultBenef: string;
  defaultWay: string;
  defaultBenefAccount: string;
  notes: string;
}

export interface Expense {
  id: string;
  ownerId: string;
  date: string;
  label: string;
  category: ExpenseCategory;
  amountCfa: number;
}

export interface CalcState {
  direction: TransferDirection;
  cur: CurrencyCode;
  mode: CalcMode;
  amount: number;
  feeOverride: string;
  rateMode: 'latest' | 'weighted';
  clientPaymentStatus: ClientPaymentStatus;
  clientPaidCfaInput: string;
}

export interface CalcResult {
  err?: 'needRate' | 'typeAmt' | 'badFee';
  direction: TransferDirection;
  cur: CurrencyCode;
  feePct: number;
  rate: number;
  paid: number;
  fee: number;
  sent: number;
  recv: number;
  gain: number;
}

export interface LegacyBackupParsed {
  version: number;
  exportedAt?: string;
  settings: {
    feePct: number;
    fundCfa: number;
    currencies?: CurrencyCode[];
  };
  hackach: Array<{
    id: string;
    date: string;
    cur: CurrencyCode;
    cfa: number;
    amt: number;
    note: string;
  }>;
  transactions: Array<{
    id: string;
    refCode: string;
    date: string;
    direction?: TransferDirection;
    cur: CurrencyCode;
    mode: CalcMode;
    client: string;
    phone: string;
    benef: string;
    way: string;
    benefAccount: string;
    note: string;
    paid: number;
    clientPaidCfa: number;
    clientPaymentStatus: ClientPaymentStatus;
    fee: number;
    feePct: number;
    sent: number;
    rate: number;
    recv: number;
    gain: number;
    status: PayoutStatus;
  }>;
  clients: Array<{
    id: string;
    name: string;
    phone: string;
    defaultBenef: string;
    defaultWay: string;
    defaultBenefAccount: string;
    notes: string;
  }>;
  expenses: Array<{
    id: string;
    date: string;
    label: string;
    category: ExpenseCategory;
    amountCfa: number;
  }>;
}
