export const CURRENCY_TOMAN = "TOMAN" as const;

export const TRANSACTION_TYPES = [
  "income",
  "expense",
  "borrowed",
  "lent",
  "debt_repayment",
  "receivable_repayment",
  "transfer",
  "debt_created",
  "receivable_created",
  "unknown",
] as const;

export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const CONFIRMED_TRANSACTION_TYPES = [
  "income",
  "expense",
  "borrowed",
  "lent",
  "debt_repayment",
  "receivable_repayment",
  "transfer",
  "debt_created",
  "receivable_created",
] as const;

export type ConfirmedTransactionType = (typeof CONFIRMED_TRANSACTION_TYPES)[number];

export const ACCOUNT_TYPES = ["bank", "card", "cash", "wallet", "other"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const DEBT_DIRECTIONS = ["owed_by_me", "owed_to_me"] as const;
export type DebtDirection = (typeof DEBT_DIRECTIONS)[number];

export const DEBT_STATUSES = ["open", "partial", "settled"] as const;
export type DebtStatus = (typeof DEBT_STATUSES)[number];

export interface AccountContextItem {
  id: string;
  name: string;
  normalizedName: string;
  aliases: string[];
  type: AccountType;
}

export interface DebtContextItem {
  id: string;
  direction: DebtDirection;
  counterparty: string;
  remainingAmount: number;
  originalAmount: number;
  dueDate: string | null;
}

export interface ExtractionTransactionDraft {
  type: TransactionType;
  amount: number | null;
  sourceAccount: string | null;
  destinationAccount: string | null;
  category: string | null;
  description: string;
  counterparty: string | null;
  occurredAt: string | null;
  dueDate: string | null;
  relatedDebtReference: string | null;
  sourceText: string;
  issues: string[];
}

export interface ExtractionResponse {
  transactions: ExtractionTransactionDraft[];
  questions: string[];
  needsClarification: boolean;
}

export interface AccountMatchCandidate {
  id: string;
  name: string;
  matchType: "exact" | "alias" | "none";
}

export interface DebtMatchCandidate {
  id: string;
  counterparty: string;
  direction: DebtDirection;
  remainingAmount: number;
  dueDate: string | null;
}

export interface EnrichedTransactionDraft extends ExtractionTransactionDraft {
  draftId: string;
  sourceAccountId: string | null;
  sourceAccountMatches: AccountMatchCandidate[];
  destinationAccountId: string | null;
  destinationAccountMatches: AccountMatchCandidate[];
  relatedDebtId: string | null;
  debtMatches: DebtMatchCandidate[];
  validationIssues: string[];
  readyToConfirm: boolean;
}

export interface VoiceParseResult {
  transcript: string;
  drafts: EnrichedTransactionDraft[];
  questions: string[];
  needsClarification: boolean;
  metrics: {
    sttModel: string;
    extractionModel: string;
    sttLatencyMs: number;
    extractionLatencyMs: number;
    audioBytes?: number;
    tokenUsage?: {
      inputTokens?: number;
      outputTokens?: number;
      totalTokens?: number;
    };
  };
}
