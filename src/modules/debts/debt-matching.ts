import { normalizePersianAccountText } from "@/modules/accounts/account-matching";
import type {
  DebtContextItem,
  DebtDirection,
  DebtMatchCandidate,
  TransactionType,
} from "@/types/finance";

export interface DebtMatchResult {
  selectedId: string | null;
  candidates: DebtMatchCandidate[];
}

function stripHonorifics(name: string): string {
  return normalizePersianAccountText(name)
    .replace(/^(آقای|خانم|اقای|جناب|مهندس|دکتر)\s+/u, "")
    .trim();
}

export function expectedDebtDirectionForTransaction(
  type: TransactionType
): DebtDirection | null {
  if (type === "debt_repayment") return "owed_by_me";
  if (type === "receivable_repayment") return "owed_to_me";
  return null;
}

export function matchExistingDebt(
  type: TransactionType,
  counterparty: string | null | undefined,
  relatedDebtReference: string | null | undefined,
  debts: DebtContextItem[]
): DebtMatchResult {
  const expectedDirection = expectedDebtDirectionForTransaction(type);
  if (!expectedDirection) {
    return { selectedId: null, candidates: [] };
  }

  const eligible = debts.filter(
    (d) => d.direction === expectedDirection && d.remainingAmount > 0
  );

  if (relatedDebtReference) {
    const direct = eligible.find((d) => d.id === relatedDebtReference);
    if (direct) {
      return {
        selectedId: direct.id,
        candidates: [
          {
            id: direct.id,
            counterparty: direct.counterparty,
            direction: direct.direction,
            remainingAmount: direct.remainingAmount,
            dueDate: direct.dueDate,
          },
        ],
      };
    }
  }

  const queryName = counterparty ? stripHonorifics(counterparty) : "";
  if (!queryName) {
    return {
      selectedId: null,
      candidates: eligible.map((d) => ({
        id: d.id,
        counterparty: d.counterparty,
        direction: d.direction,
        remainingAmount: d.remainingAmount,
        dueDate: d.dueDate,
      })),
    };
  }

  const matched = eligible.filter((d) => {
    const normParty = stripHonorifics(d.counterparty);
    return (
      normParty === queryName ||
      normParty.includes(queryName) ||
      queryName.includes(normParty)
    );
  });

  const candidates: DebtMatchCandidate[] = matched.map((d) => ({
    id: d.id,
    counterparty: d.counterparty,
    direction: d.direction,
    remainingAmount: d.remainingAmount,
    dueDate: d.dueDate,
  }));

  if (candidates.length === 1) {
    return { selectedId: candidates[0]!.id, candidates };
  }

  return { selectedId: null, candidates };
}
