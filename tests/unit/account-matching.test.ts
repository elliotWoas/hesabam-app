import { describe, expect, it } from "vitest";
import {
  matchAccountName,
  normalizePersianAccountText,
} from "@/modules/accounts/account-matching";
import { EVAL_ACCOUNTS } from "../fixtures/persian-eval-cases";

describe("account normalization and deterministic matching", () => {
  it("normalizes Arabic characters, ZWNJ, and bank prefixes", () => {
    expect(normalizePersianAccountText("كارت بانك مهر ايران")).toBe("مهر ایران");
    expect(normalizePersianAccountText("  حساب   پاسارگاد  ")).toBe("پاسارگاد");
    expect(normalizePersianAccountText("بلو‌بانک")).toBe("بلو بانک");
  });

  it("matches exact and spoken bank aliases deterministically", () => {
    const mehr = matchAccountName("کارت مهر", EVAL_ACCOUNTS);
    expect(mehr.selectedId).toBe("acc-mehr");

    const mehrPossessive = matchAccountName("مهرم", EVAL_ACCOUNTS);
    expect(mehrPossessive.selectedId).toBe("acc-mehr");

    const pasargad = matchAccountName("بانک پاسارگاد", EVAL_ACCOUNTS);
    expect(pasargad.selectedId).toBe("acc-pasargad");

    const blu = matchAccountName("بلوبانک", EVAL_ACCOUNTS);
    expect(blu.selectedId).toBe("acc-blu");

    const cash = matchAccountName("کیف پول", EVAL_ACCOUNTS);
    expect(cash.selectedId).toBe("acc-cash");
  });

  it("requires manual selection when multiple accounts share a matching alias", () => {
    const duplicateAccounts = [
      ...EVAL_ACCOUNTS,
      {
        id: "acc-mehr-2",
        name: "مهر کاری",
        normalizedName: "مهر کاری",
        aliases: ["مهر"],
        type: "bank" as const,
      },
    ];
    const match = matchAccountName("کارت مهر", duplicateAccounts);
    expect(match.selectedId).toBeNull();
    expect(match.candidates.length).toBeGreaterThanOrEqual(1);
  });

  it("returns no match when account does not exist", () => {
    const res = matchAccountName("سپه", EVAL_ACCOUNTS);
    expect(res.selectedId).toBeNull();
    expect(res.candidates).toEqual([]);
  });
});
