import { toEnglishDigits } from "@/lib/persian";
import type {
  AccountContextItem,
  AccountMatchCandidate,
} from "@/types/finance";

const STRIP_PREFIXES = [
  "شماره کارت",
  "حساب بانکی",
  "کارت بانکی",
  "بانک",
  "کارت",
  "حساب",
];

const BANK_SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ["مهر", "مهر ایران", "قرض الحسنه مهر", "قرض الحسنه مهر ایران"],
  ["پاسارگاد"],
  ["ملت"],
  ["ملی"],
  ["سامان"],
  ["رسالت"],
  ["تجارت"],
  ["صادرات"],
  ["سپه"],
  ["بلو", "بلوبانک", "بلو بانک"],
  ["کشاورزی"],
  ["رفاه"],
  ["شهر"],
  ["آینده"],
  ["سینا"],
  ["اقتصاد نوین"],
  ["پست بانک"],
  ["دی"],
  ["پارسیان"],
  ["گردشگری"],
  ["ایران زمین"],
  ["کارآفرین"],
  ["نقد", "نقدی", "پول نقد", "کیف پول"],
];

const SYNONYM_LOOKUP = new Map<string, string>();
for (const group of BANK_SYNONYM_GROUPS) {
  const canonical = group[0]!;
  for (const term of group) {
    SYNONYM_LOOKUP.set(normalizePersianAccountText(term), canonical);
  }
}

export function normalizePersianAccountText(input: string): string {
  let normalized = toEnglishDigits(input)
    .replace(/[\u200c\u200d\u200e\u200f]/g, " ") // ZWNJ / directional marks
    .replace(/[ًٌٍَُِّْٰ]/g, "") // Arabic diacritics
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/ة/g, "ه")
    .replace(/آ/g, "ا")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

  // Strip possessive trailing "م" only when preceded by a known prefix or standalone suffix is explicit?
  // Wait: "حساب مهرم" -> extraction model strips possessive, but normalize common prefixes cleanly.
  let changed = true;
  while (changed) {
    changed = false;
    for (const prefix of STRIP_PREFIXES) {
      if (normalized.startsWith(`${prefix} `)) {
        normalized = normalized.slice(prefix.length + 1).trim();
        changed = true;
      }
    }
  }

  return normalized;
}

function getCanonicalBankKey(normalized: string): string | null {
  if (SYNONYM_LOOKUP.has(normalized)) {
    return SYNONYM_LOOKUP.get(normalized)!;
  }
  // Handle trailing possessive "م" (e.g. "مهرم" -> "مهر") if it matches a known bank synonym
  if (normalized.endsWith("م") && normalized.length > 2) {
    const withoutPossessive = normalized.slice(0, -1);
    if (SYNONYM_LOOKUP.has(withoutPossessive)) {
      return SYNONYM_LOOKUP.get(withoutPossessive)!;
    }
  }
  return null;
}

export interface AccountMatchResult {
  selectedId: string | null;
  candidates: AccountMatchCandidate[];
}

export function matchAccountName(
  spokenName: string | null | undefined,
  accounts: AccountContextItem[]
): AccountMatchResult {
  if (!spokenName || !spokenName.trim()) {
    return { selectedId: null, candidates: [] };
  }

  const normalizedQuery = normalizePersianAccountText(spokenName);
  if (!normalizedQuery) {
    return { selectedId: null, candidates: [] };
  }

  const exactMatches: AccountMatchCandidate[] = [];
  const aliasMatches: AccountMatchCandidate[] = [];

  const queryCanonical = getCanonicalBankKey(normalizedQuery);

  for (const account of accounts) {
    const normAccountName =
      account.normalizedName || normalizePersianAccountText(account.name);

    if (normAccountName === normalizedQuery) {
      exactMatches.push({ id: account.id, name: account.name, matchType: "exact" });
      continue;
    }

    const normalizedAliases = account.aliases.map((a) =>
      normalizePersianAccountText(a)
    );
    if (normalizedAliases.includes(normalizedQuery)) {
      aliasMatches.push({ id: account.id, name: account.name, matchType: "alias" });
      continue;
    }

    if (queryCanonical) {
      const accountCanonical = getCanonicalBankKey(normAccountName);
      const aliasCanonicals = normalizedAliases
        .map((a) => getCanonicalBankKey(a))
        .filter((v): v is string => v !== null);
      if (
        accountCanonical === queryCanonical ||
        aliasCanonicals.includes(queryCanonical)
      ) {
        aliasMatches.push({ id: account.id, name: account.name, matchType: "alias" });
      }
    }
  }

  if (exactMatches.length === 1 && aliasMatches.length === 0) {
    return { selectedId: exactMatches[0]!.id, candidates: exactMatches };
  }
  const combined = [...exactMatches, ...aliasMatches];
  if (combined.length === 1) {
    return { selectedId: combined[0]!.id, candidates: combined };
  }
  if (combined.length > 1) {
    return { selectedId: null, candidates: combined };
  }

  return { selectedId: null, candidates: [] };
}
