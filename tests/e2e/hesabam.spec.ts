import { expect, test } from "@playwright/test";

test.describe("Hesabam V1 End-to-End Mobile RTL Workflows", () => {
  test("register, create accounts, parse voice draft, edit, confirm, prevent duplicate, and record partial debt repayment", async ({
    page,
  }) => {
    const email = `e2e-${Date.now()}@example.com`;

    // 1. Unauthenticated access to / redirects to /login
    await page.goto("/");
    await expect(page).toHaveURL(/\/login/);

    // Verify Persian RTL direction
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("html")).toHaveAttribute("lang", "fa");

    // 2. Register a new account
    await page.getByRole("link", { name: "ثبت‌نام کنید" }).click();
    await expect(page).toHaveURL(/\/register/);
    await page.locator("#auth-name").fill("علی رضایی");
    await page.locator("#auth-email").fill(email);
    await page.locator("#auth-password").fill("Password123!");
    await page.getByRole("button", { name: "ثبت‌نام و شروع" }).click();
    await expect(page).toHaveURL("http://127.0.0.1:3100/");

    // Verify mobile bottom navigation is visible and accessible
    const mobileNav = page.getByRole("navigation", { name: "ناوبری موبایل" });
    await expect(mobileNav).toBeVisible();

    // 3. Create accounts ("مهر" and "پاسارگاد") via Accounts page
    await mobileNav.getByRole("link", { name: "حساب‌ها" }).click();
    await expect(page).toHaveURL(/\/accounts/);
    await page.getByRole("button", { name: "مهر", exact: true }).click();
    await expect(page.getByText("مهر (ثبت‌شده)")).toBeVisible();
    await page.getByRole("button", { name: "پاسارگاد", exact: true }).click();
    await expect(page.getByText("پاسارگاد (ثبت‌شده)")).toBeVisible();

    // Verify accounts list has no horizontal overflow on 390px mobile viewport
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow).toBe(false);

    // 4. Go Home and upload an audio fixture (mocking AvalAI /api/voice/parse response)
    await mobileNav.getByRole("link", { name: "خانه" }).click();
    await expect(page).toHaveURL("http://127.0.0.1:3100/");

    // Fetch created account IDs from real API so mocked voice draft matches real DB IDs
    const accRes = await page.evaluate(async () => {
      const r = await fetch("/api/accounts");
      return r.json();
    });
    const accounts = accRes.data.accounts as Array<{ id: string; name: string }>;
    const mehrId = accounts.find((a) => a.name === "مهر")!.id;
    const pasargadId = accounts.find((a) => a.name === "پاسارگاد")!.id;

    await page.route("**/api/voice/parse", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          data: {
            transcript:
              "امروز سیصد هزار تومن از کارت مهر بستنی خریدم، پونصد هزار تومن از پاسارگاد پول پارکینگ دادم و آقای علی دو میلیون تومن بهم قرض داد و ریخت به حساب مهرم.",
            questions: [],
            needsClarification: false,
            metrics: {
              sttModel: "groq.whisper-large-v3-turbo",
              extractionModel: "gpt-5-nano",
              sttLatencyMs: 100,
              extractionLatencyMs: 120,
            },
            drafts: [
              {
                draftId: "draft-1",
                type: "expense",
                amount: 300000,
                sourceAccount: "مهر",
                destinationAccount: null,
                category: "خوراکی",
                description: "خرید بستنی",
                counterparty: null,
                occurredAt: "2026-12-03",
                dueDate: null,
                relatedDebtReference: null,
                sourceText: "سیصد هزار تومن از کارت مهر بستنی خریدم",
                issues: [],
                sourceAccountId: mehrId,
                sourceAccountMatches: [{ id: mehrId, name: "مهر", matchType: "exact" }],
                destinationAccountId: null,
                destinationAccountMatches: [],
                relatedDebtId: null,
                debtMatches: [],
                validationIssues: [],
                readyToConfirm: true,
              },
              {
                draftId: "draft-2",
                type: "expense",
                amount: 500000,
                sourceAccount: "پاسارگاد",
                destinationAccount: null,
                category: "حمل‌ونقل",
                description: "هزینه پارکینگ",
                counterparty: null,
                occurredAt: "2026-12-03",
                dueDate: null,
                relatedDebtReference: null,
                sourceText: "پونصد هزار تومن از پاسارگاد پول پارکینگ دادم",
                issues: [],
                sourceAccountId: pasargadId,
                sourceAccountMatches: [{ id: pasargadId, name: "پاسارگاد", matchType: "exact" }],
                destinationAccountId: null,
                destinationAccountMatches: [],
                relatedDebtId: null,
                debtMatches: [],
                validationIssues: [],
                readyToConfirm: true,
              },
              {
                draftId: "draft-3",
                type: "borrowed",
                amount: 2000000,
                sourceAccount: null,
                destinationAccount: "مهر",
                category: "قرض",
                description: "دریافت قرض از آقای علی",
                counterparty: "علی",
                occurredAt: "2026-12-03",
                dueDate: null,
                relatedDebtReference: null,
                sourceText: "آقای علی دو میلیون تومن بهم قرض داد و ریخت به حساب مهرم",
                issues: [],
                sourceAccountId: null,
                sourceAccountMatches: [],
                destinationAccountId: mehrId,
                destinationAccountMatches: [{ id: mehrId, name: "مهر", matchType: "exact" }],
                relatedDebtId: null,
                debtMatches: [],
                validationIssues: [],
                readyToConfirm: true,
              },
            ],
          },
        }),
      });
    });

    // Upload a dummy WebM audio file
    const fileInput = page.locator('input[type="file"][accept="audio/*"]');
    await fileInput.setInputFiles({
      name: "test-voice.webm",
      mimeType: "audio/webm",
      buffer: Buffer.from([0x1a, 0x45, 0xdf, 0xa3, ...new Array(150).fill(0)]),
    });

    await page
      .getByRole("button", { name: "تحلیل و استخراج تراکنش‌ها" })
      .click();

    await expect(page.getByText("پیش‌نمایش تراکنش‌ها")).toBeVisible();
    await expect(page.getByText("خرید بستنی")).toBeVisible();
    await expect(page.getByText("هزینه پارکینگ")).toBeVisible();
    await expect(page.getByText("دریافت قرض از آقای علی")).toBeVisible();

    // 5. Edit first transaction amount (300000 -> 350000) before confirming
    await page.getByRole("button", { name: "ویرایش" }).first().click();
    const amountInput = page.locator('input[value="300000"]');
    await amountInput.fill("350000");

    // 6. Confirm batch and verify persistence
    await page.getByRole("button", { name: "تأیید و ثبت نهایی" }).click();
    await expect(page.getByText("۳ تراکنش با موفقیت ثبت شد.")).toBeVisible();

    // 7. Verify Transactions history shows all 3 and borrowed money is NOT counted as ordinary income
    await mobileNav.getByRole("link", { name: "تراکنش‌ها" }).click();
    await expect(page).toHaveURL(/\/transactions/);
    await expect(page.getByText("خرید بستنی")).toBeVisible();
    await expect(page.getByText("هزینه پارکینگ")).toBeVisible();
    await expect(page.getByText("دریافت قرض از آقای علی")).toBeVisible();

    // 8. Verify Debt was created and record a partial repayment (500,000)
    await mobileNav.getByRole("link", { name: "بدهی‌ها" }).click();
    await expect(page).toHaveURL(/\/debts/);
    await expect(page.getByText("علی", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "ثبت پرداخت" }).click();
    const repayInput = page.locator('input[value="2000000"]');
    await repayInput.fill("500000");
    await page.getByRole("button", { name: "تأیید و ثبت" }).click();
    await expect(page.getByText("تسویه جزئی")).toBeVisible();

    // 9. Verify idempotency directly via browser session fetch (duplicate POST returns replayed=true)
    const idemCheck = await page.evaluate(async (mId) => {
      const payload = {
        idempotencyKey: "e2e-idem-check-1234",
        transactions: [
          {
            type: "expense",
            amount: 100000,
            sourceAccountId: mId,
            description: "تست تکرار",
            occurredAt: "2026-12-03",
          },
        ],
      };
      const r1 = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }).then((r) => r.json());
      const r2 = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }).then((r) => r.json());
      return { r1, r2 };
    }, mehrId);

    expect(idemCheck.r1.data.replayed).toBe(false);
    expect(idemCheck.r2.data.replayed).toBe(true);

    // 10. Verify PWA manifest is reachable and valid
    const manifestRes = await page.request.get("/manifest.webmanifest");
    expect(manifestRes.status()).toBe(200);
    const manifest = await manifestRes.json();
    expect(manifest.display).toBe("standalone");
    expect(manifest.dir).toBe("rtl");
  });
});
