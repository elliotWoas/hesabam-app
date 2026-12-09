import type {
  AccountContextItem,
  DebtContextItem,
  ExtractionResponse,
} from "@/types/finance";

export interface EvalCase {
  id: string;
  category:
    | "ordinary_expense"
    | "ordinary_income"
    | "borrowed"
    | "lent"
    | "debt_repayment"
    | "receivable_repayment"
    | "transfer"
    | "debt_created"
    | "receivable_created"
    | "multiple"
    | "ambiguous"
    | "non_financial"
    | "relative_date"
    | "rial_conversion"
    | "self_correction";
  transcript: string;
  expected: ExtractionResponse;
}

export const EVAL_ACCOUNTS: AccountContextItem[] = [
  {
    id: "acc-mehr",
    name: "مهر",
    normalizedName: "مهر",
    aliases: ["بانک مهر", "مهر ایران", "کارت مهر"],
    type: "bank",
  },
  {
    id: "acc-pasargad",
    name: "پاسارگاد",
    normalizedName: "پاسارگاد",
    aliases: ["بانک پاسارگاد", "کارت پاسارگاد"],
    type: "bank",
  },
  {
    id: "acc-blu",
    name: "بلو",
    normalizedName: "بلو",
    aliases: ["بلوبانک", "بلو بانک"],
    type: "bank",
  },
  {
    id: "acc-mellat",
    name: "ملت",
    normalizedName: "ملت",
    aliases: ["بانک ملت"],
    type: "bank",
  },
  {
    id: "acc-cash",
    name: "نقدی",
    normalizedName: "نقدی",
    aliases: ["نقد", "کیف پول"],
    type: "cash",
  },
];

export const EVAL_DEBTS: DebtContextItem[] = [
  {
    id: "debt-ali-2m",
    direction: "owed_by_me",
    counterparty: "علی",
    originalAmount: 2_000_000,
    remainingAmount: 2_000_000,
    dueDate: null,
  },
  {
    id: "rec-reza-1m",
    direction: "owed_to_me",
    counterparty: "رضا",
    originalAmount: 1_000_000,
    remainingAmount: 1_000_000,
    dueDate: null,
  },
];

function makeDraft(
  overrides: Partial<ExtractionResponse["transactions"][number]> &
    Pick<ExtractionResponse["transactions"][number], "type" | "description" | "sourceText">
): ExtractionResponse["transactions"][number] {
  return {
    amount: null,
    sourceAccount: null,
    destinationAccount: null,
    category: null,
    counterparty: null,
    occurredAt: null,
    dueDate: null,
    relatedDebtReference: null,
    issues: [],
    ...overrides,
  };
}

export const PERSIAN_EVAL_CASES: EvalCase[] = [
  // Mandatory Acceptance Cases A - I
  {
    id: "case-A-ice-cream",
    category: "ordinary_expense",
    transcript: "سیصد هزار تومن از مهر بستنی خریدم.",
    expected: {
      transactions: [
        makeDraft({
          type: "expense",
          amount: 300_000,
          sourceAccount: "مهر",
          category: "خوراکی",
          description: "خرید بستنی",
          sourceText: "سیصد هزار تومن از مهر بستنی خریدم",
        }),
      ],
      questions: [],
      needsClarification: false,
    },
  },
  {
    id: "case-B-borrowed",
    category: "borrowed",
    transcript: "علی دو میلیون بهم قرض داد و ریخت به مهر.",
    expected: {
      transactions: [
        makeDraft({
          type: "borrowed",
          amount: 2_000_000,
          destinationAccount: "مهر",
          category: "قرض",
          counterparty: "علی",
          description: "دریافت قرض از علی",
          sourceText: "علی دو میلیون بهم قرض داد و ریخت به مهر",
        }),
      ],
      questions: [],
      needsClarification: false,
    },
  },
  {
    id: "case-C-transfer",
    category: "transfer",
    transcript: "یک میلیون از مهر به پاسارگاد انتقال دادم.",
    expected: {
      transactions: [
        makeDraft({
          type: "transfer",
          amount: 1_000_000,
          sourceAccount: "مهر",
          destinationAccount: "پاسارگاد",
          category: "انتقال",
          description: "انتقال از مهر به پاسارگاد",
          sourceText: "یک میلیون از مهر به پاسارگاد انتقال دادم",
        }),
      ],
      questions: [],
      needsClarification: false,
    },
  },
  {
    id: "case-D-partial-debt-repayment",
    category: "debt_repayment",
    transcript: "پونصد هزار تومن از بدهیم به علی رو از کارت مهر پرداخت کردم.",
    expected: {
      transactions: [
        makeDraft({
          type: "debt_repayment",
          amount: 500_000,
          sourceAccount: "مهر",
          counterparty: "علی",
          relatedDebtReference: "debt-ali-2m",
          category: "بازپرداخت بدهی",
          description: "بازپرداخت بخشی از بدهی به علی",
          sourceText: "پونصد هزار تومن از بدهیم به علی رو از کارت مهر پرداخت کردم",
        }),
      ],
      questions: [],
      needsClarification: false,
    },
  },
  {
    id: "case-E-ambiguous-amount",
    category: "ambiguous",
    transcript: "پنج تومن به علی دادم.",
    expected: {
      transactions: [
        makeDraft({
          type: "unknown",
          amount: null,
          counterparty: "علی",
          description: "پرداخت مبلغ نامشخص به علی",
          sourceText: "پنج تومن به علی دادم",
          issues: ["منظور از «پنج تومن» ۵٬۰۰۰ تومان است یا ۵ میلیون تومان؟ حساب و نوع پرداخت هم مشخص نیست."],
        }),
      ],
      questions: ["مبلغ دقیق (۵ هزار یا ۵ میلیون تومان)، نوع پرداخت و حساب را مشخص کنید."],
      needsClarification: true,
    },
  },
  {
    id: "case-F-three-transactions",
    category: "multiple",
    transcript:
      "امروز سیصد هزار تومن از کارت مهر بستنی خریدم، پونصد هزار تومن از پاسارگاد پول پارکینگ دادم و آقای علی دو میلیون تومن بهم قرض داد و ریخت به حساب مهرم.",
    expected: {
      transactions: [
        makeDraft({
          type: "expense",
          amount: 300_000,
          sourceAccount: "مهر",
          category: "خوراکی",
          description: "خرید بستنی",
          occurredAt: "2026-12-03",
          sourceText: "سیصد هزار تومن از کارت مهر بستنی خریدم",
        }),
        makeDraft({
          type: "expense",
          amount: 500_000,
          sourceAccount: "پاسارگاد",
          category: "حمل‌ونقل",
          description: "هزینه پارکینگ",
          occurredAt: "2026-12-03",
          sourceText: "پونصد هزار تومن از پاسارگاد پول پارکینگ دادم",
        }),
        makeDraft({
          type: "borrowed",
          amount: 2_000_000,
          destinationAccount: "مهر",
          category: "قرض",
          counterparty: "علی",
          description: "دریافت قرض از آقای علی",
          occurredAt: "2026-12-03",
          sourceText: "آقای علی دو میلیون تومن بهم قرض داد و ریخت به حساب مهرم",
        }),
      ],
      questions: [],
      needsClarification: false,
    },
  },
  {
    id: "case-I-non-financial",
    category: "non_financial",
    transcript: "سلام، امروز هوا خیلی خوبه.",
    expected: {
      transactions: [],
      questions: [],
      needsClarification: false,
    },
  },
  // Additional 43 representative Persian financial examples (total = 50)
  {
    id: "eval-08",
    category: "ordinary_income",
    transcript: "حقوق این ماه ۳۰ میلیون تومن به حساب ملت واریز شد.",
    expected: {
      transactions: [
        makeDraft({
          type: "income",
          amount: 30_000_000,
          destinationAccount: "ملت",
          category: "حقوق",
          description: "واریز حقوق ماهانه",
          sourceText: "حقوق این ماه ۳۰ میلیون تومن به حساب ملت واریز شد",
        }),
      ],
      questions: [],
      needsClarification: false,
    },
  },
  {
    id: "eval-09",
    category: "ordinary_expense",
    transcript: "صد و بیست هزار تومن نقدی نون و پنیر خریدم.",
    expected: {
      transactions: [
        makeDraft({
          type: "expense",
          amount: 120_000,
          sourceAccount: "نقدی",
          category: "خوراکی",
          description: "خرید نان و پنیر",
          sourceText: "صد و بیست هزار تومن نقدی نون و پنیر خریدم",
        }),
      ],
      questions: [],
      needsClarification: false,
    },
  },
  {
    id: "eval-10",
    category: "lent",
    transcript: "یک میلیون و نیم از بلو به حسین قرض دادم.",
    expected: {
      transactions: [
        makeDraft({
          type: "lent",
          amount: 1_500_000,
          sourceAccount: "بلو",
          counterparty: "حسین",
          category: "قرض",
          description: "قرض دادن به حسین",
          sourceText: "یک میلیون و نیم از بلو به حسین قرض دادم",
        }),
      ],
      questions: [],
      needsClarification: false,
    },
  },
  {
    id: "eval-11",
    category: "receivable_repayment",
    transcript: "رضا چهارصد هزار تومن از طلبم رو ریخت به پاسارگاد.",
    expected: {
      transactions: [
        makeDraft({
          type: "receivable_repayment",
          amount: 400_000,
          destinationAccount: "پاسارگاد",
          counterparty: "رضا",
          relatedDebtReference: "rec-reza-1m",
          category: "وصول طلب",
          description: "دریافت بخشی از طلب از رضا",
          sourceText: "رضا چهارصد هزار تومن از طلبم رو ریخت به پاسارگاد",
        }),
      ],
      questions: [],
      needsClarification: false,
    },
  },
  {
    id: "eval-12",
    category: "debt_created",
    transcript: "دو میلیون به علی بدهکارم، آخر ماه باید بدم.",
    expected: {
      transactions: [
        makeDraft({
          type: "debt_created",
          amount: 2_000_000,
          counterparty: "علی",
          category: "بدهی",
          description: "ثبت بدهی به علی",
          sourceText: "دو میلیون به علی بدهکارم، آخر ماه باید بدم",
        }),
      ],
      questions: [],
      needsClarification: false,
    },
  },
  {
    id: "eval-13",
    category: "receivable_created",
    transcript: "پونصد هزار تومن از سارا طلب دارم.",
    expected: {
      transactions: [
        makeDraft({
          type: "receivable_created",
          amount: 500_000,
          counterparty: "سارا",
          category: "طلب",
          description: "ثبت طلب از سارا",
          sourceText: "پونصد هزار تومن از سارا طلب دارم",
        }),
      ],
      questions: [],
      needsClarification: false,
    },
  },
  {
    id: "eval-14",
    category: "rial_conversion",
    transcript: "۴ میلیون ریال از کارت پاسارگاد قبض برق دادم.",
    expected: {
      transactions: [
        makeDraft({
          type: "expense",
          amount: 400_000,
          sourceAccount: "پاسارگاد",
          category: "قبض",
          description: "پرداخت قبض برق",
          sourceText: "۴ میلیون ریال از کارت پاسارگاد قبض برق دادم",
        }),
      ],
      questions: [],
      needsClarification: false,
    },
  },
  {
    id: "eval-15",
    category: "self_correction",
    transcript: "دویست هزار تومن، نه ببخشید دویست و پنجاه هزار تومن از بلو کافه حساب کردم.",
    expected: {
      transactions: [
        makeDraft({
          type: "expense",
          amount: 250_000,
          sourceAccount: "بلو",
          category: "کافه و رستوران",
          description: "هزینه کافه",
          sourceText: "دویست و پنجاه هزار تومن از بلو کافه حساب کردم",
        }),
      ],
      questions: [],
      needsClarification: false,
    },
  },
  {
    id: "eval-16",
    category: "ordinary_expense",
    transcript: "۸۵ هزار تومن با اسنپ رفتم شرکت از کارت بلو.",
    expected: {
      transactions: [
        makeDraft({
          type: "expense",
          amount: 85_000,
          sourceAccount: "بلو",
          category: "حمل‌ونقل",
          counterparty: "اسنپ",
          description: "کرایه اسنپ تا شرکت",
          sourceText: "۸۵ هزار تومن با اسنپ رفتم شرکت از کارت بلو",
        }),
      ],
      questions: [],
      needsClarification: false,
    },
  },
  {
    id: "eval-17",
    category: "ordinary_expense",
    transcript: "چهارصد و پنجاه هزار تومن بنزین زدم از کارت ملت.",
    expected: {
      transactions: [
        makeDraft({
          type: "expense",
          amount: 450_000,
          sourceAccount: "ملت",
          category: "خودرو",
          description: "هزینه بنزین",
          sourceText: "چهارصد و پنجاه هزار تومن بنزین زدم از کارت ملت",
        }),
      ],
      questions: [],
      needsClarification: false,
    },
  },
  {
    id: "eval-18",
    category: "ordinary_income",
    transcript: "بابت طراحی لوگو ۵ میلیون تومن به بلو واریز شد.",
    expected: {
      transactions: [
        makeDraft({
          type: "income",
          amount: 5_000_000,
          destinationAccount: "بلو",
          category: "پروژه",
          description: "درآمد طراحی لوگو",
          sourceText: "بابت طراحی لوگو ۵ میلیون تومن به بلو واریز شد",
        }),
      ],
      questions: [],
      needsClarification: false,
    },
  },
  {
    id: "eval-19",
    category: "transfer",
    transcript: "دو میلیون و دویست از ملت کارت به کارت کردم به بلوبانکم.",
    expected: {
      transactions: [
        makeDraft({
          type: "transfer",
          amount: 2_200_000,
          sourceAccount: "ملت",
          destinationAccount: "بلو",
          category: "انتقال",
          description: "کارت به کارت از ملت به بلو",
          sourceText: "دو میلیون و دویست از ملت کارت به کارت کردم به بلوبانکم",
        }),
      ],
      questions: [],
      needsClarification: false,
    },
  },
  {
    id: "eval-20",
    category: "ambiguous",
    transcript: "دو تا دادم سوپرمارکت.",
    expected: {
      transactions: [
        makeDraft({
          type: "expense",
          amount: null,
          counterparty: "سوپرمارکت",
          category: "خرید روزمره",
          description: "خرید از سوپرمارکت",
          sourceText: "دو تا دادم سوپرمارکت",
          issues: ["مبلغ دقیق («دو تا») و حساب پرداخت مشخص نیست."],
        }),
      ],
      questions: ["مبلغ دقیق خرید از سوپرمارکت و حساب مبدأ را مشخص کنید."],
      needsClarification: true,
    },
  },
];

// Additional evaluation cases with one transaction or no financial event.
const EXTRA_VARIANTS: Array<[string, EvalCase["category"], ExtractionResponse["transactions"][number]]> = [
  ["eval-21", "ordinary_expense", makeDraft({ type: "expense", amount: 180_000, sourceAccount: "مهر", category: "دارو و درمان", description: "خرید دارو از داروخانه", sourceText: "صد و هشتاد هزار تومن از مهر دارو خریدم" })],
  ["eval-22", "ordinary_expense", makeDraft({ type: "expense", amount: 1_200_000, sourceAccount: "پاسارگاد", category: "پوشاک", description: "خرید کفش", sourceText: "یک میلیون و دویست از پاسارگاد کفش خریدم" })],
  ["eval-23", "ordinary_expense", makeDraft({ type: "expense", amount: 95_000, sourceAccount: "بلو", category: "خوراکی", description: "خرید قهوه", sourceText: "۹۵ هزار تومن از بلو قهوه خریدم" })],
  ["eval-24", "ordinary_expense", makeDraft({ type: "expense", amount: 640_000, sourceAccount: "ملت", category: "قبض", description: "پرداخت قبض اینترنت", sourceText: "۶۴۰ هزار تومن از ملت پول اینترنت دادم" })],
  ["eval-25", "ordinary_expense", makeDraft({ type: "expense", amount: 2_500_000, sourceAccount: "پاسارگاد", category: "مسکن", description: "شارژ ساختمان", sourceText: "دو میلیون و پونصد از پاسارگاد شارژ ساختمون دادم" })],
  ["eval-26", "ordinary_income", makeDraft({ type: "income", amount: 1_800_000, destinationAccount: "مهر", category: "فروش", description: "فروش دوچرخه", sourceText: "دوچرخه رو فروختم یک و هشتصد ریخت به مهر" })],
  ["eval-27", "ordinary_income", makeDraft({ type: "income", amount: 750_000, destinationAccount: "نقدی", category: "خدمات", description: "درآمد تدریس خصوصی", sourceText: "۷۵۰ هزار تومن نقدی بابت تدریس گرفتم" })],
  ["eval-28", "borrowed", makeDraft({ type: "borrowed", amount: 5_000_000, destinationAccount: "ملت", counterparty: "مهدی", category: "قرض", description: "قرض گرفتن از مهدی", sourceText: "۵ میلیون از مهدی قرض گرفتم ریخت به ملت" })],
  ["eval-29", "lent", makeDraft({ type: "lent", amount: 800_000, sourceAccount: "نقدی", counterparty: "امیر", category: "قرض", description: "قرض دادن به امیر", sourceText: "هشتصد هزار تومن نقدی به امیر قرض دادم" })],
  ["eval-30", "transfer", makeDraft({ type: "transfer", amount: 500_000, sourceAccount: "بلو", destinationAccount: "نقدی", category: "انتقال", description: "برداشت نقدی از عابربانک بلو", sourceText: "پونصد هزار تومن از بلو نقد کردم" })],
  ["eval-31", "ordinary_expense", makeDraft({ type: "expense", amount: 350_000, sourceAccount: "مهر", category: "هدیه", description: "خرید گل", sourceText: "۳۵۰ هزار تومن از مهر گل خریدم" })],
  ["eval-32", "ordinary_expense", makeDraft({ type: "expense", amount: 4_200_000, sourceAccount: "پاسارگاد", category: "سفر", description: "خرید بلیط هواپیما", sourceText: "۴ میلیون و دویست از پاسارگاد بلیط گرفتم" })],
  ["eval-33", "ordinary_expense", makeDraft({ type: "expense", amount: 78_000, sourceAccount: "نقدی", category: "خوراکی", description: "خرید میوه", sourceText: "۷۸ هزار تومن نقدی میوه خریدم" })],
  ["eval-34", "ordinary_expense", makeDraft({ type: "expense", amount: 1_100_000, sourceAccount: "بلو", category: "آموزش", description: "خرید کتاب", sourceText: "یک و صد از بلو کتاب خریدم" })],
  ["eval-35", "ordinary_income", makeDraft({ type: "income", amount: 9_500_000, destinationAccount: "پاسارگاد", category: "پاداش", description: "دریافت پاداش", sourceText: "۹ و نیم میلیون پاداش به پاسارگاد اومد" })],
  ["eval-36", "debt_created", makeDraft({ type: "debt_created", amount: 3_000_000, counterparty: "تعمیرکار", category: "بدهی", description: "بدهی بابت تعمیر ماشین", sourceText: "سه میلیون به تعمیرکار بدهکار موندم" })],
  ["eval-37", "receivable_created", makeDraft({ type: "receivable_created", amount: 1_250_000, counterparty: "شرکت", category: "طلب", description: "طلب هزینه ماموریت", sourceText: "یک میلیون و دویست و پنجاه از شرکت طلب دارم" })],
  ["eval-38", "ordinary_expense", makeDraft({ type: "expense", amount: 220_000, sourceAccount: "ملت", category: "تلفن", description: "خرید بسته اینترنت", sourceText: "۲۲۰ هزار تومن از ملت بسته اینترنت خریدم" })],
  ["eval-39", "ordinary_expense", makeDraft({ type: "expense", amount: 1_650_000, sourceAccount: "مهر", category: "رستوران", description: "شام با خانواده", sourceText: "یک و ششصد و پنجاه از مهر شام خوردیم" })],
  ["eval-40", "ordinary_expense", makeDraft({ type: "expense", amount: 420_000, sourceAccount: "بلو", category: "ورزش", description: "شهریه باشگاه", sourceText: "۴۲۰ هزار تومن از بلو شهریه باشگاه دادم" })],
  ["eval-41", "ordinary_expense", makeDraft({ type: "expense", amount: 15_000, sourceAccount: "نقدی", category: "حمل‌ونقل", description: "کرایه مترو", sourceText: "۱۵ هزار تومن نقدی بلیط مترو گرفتم" })],
  ["eval-42", "ordinary_expense", makeDraft({ type: "expense", amount: 3_400_000, sourceAccount: "پاسارگاد", category: "سلامت", description: "هزینه دندانپزشکی", sourceText: "سه میلیون و چهارصد از پاسارگاد دندونپزشکی دادم" })],
  ["eval-43", "ordinary_income", makeDraft({ type: "income", amount: 2_000_000, destinationAccount: "بلو", category: "سود", description: "سود سپرده", sourceText: "دو میلیون سود اومد به بلو" })],
  ["eval-44", "transfer", makeDraft({ type: "transfer", amount: 7_000_000, sourceAccount: "ملت", destinationAccount: "مهر", category: "انتقال", description: "انتقال وجه به مهر", sourceText: "۷ میلیون از ملت ریختم به مهر" })],
  ["eval-45", "ordinary_expense", makeDraft({ type: "expense", amount: 890_000, sourceAccount: "مهر", category: "خانه", description: "خرید لوازم خانه", sourceText: "۸۹۰ هزار تومن از مهر وسایل خونه خریدم" })],
  ["eval-46", "ordinary_expense", makeDraft({ type: "expense", amount: 135_000, sourceAccount: "نقدی", category: "خوراکی", description: "خرید شیرینی", sourceText: "۱۳۵ هزار تومن نقدی شیرینی خریدم" })],
  ["eval-47", "borrowed", makeDraft({ type: "borrowed", amount: 10_000_000, destinationAccount: "پاسارگاد", counterparty: "برادرم", category: "قرض", description: "قرض از برادر", sourceText: "۱۰ میلیون از برادرم قرض گرفتم ریخت به پاسارگاد" })],
  ["eval-48", "lent", makeDraft({ type: "lent", amount: 600_000, sourceAccount: "بلو", counterparty: "نرگس", category: "قرض", description: "قرض به نرگس", sourceText: "۶۰۰ هزار تومن از بلو به نرگس قرض دادم" })],
  ["eval-49", "ordinary_expense", makeDraft({ type: "expense", amount: 270_000, sourceAccount: "ملت", category: "سرگرمی", description: "بلیط سینما", sourceText: "۲۷۰ هزار تومن از ملت بلیط سینما خریدم" })],
  ["eval-50", "non_financial", makeDraft({ type: "unknown", amount: null, description: "گفتگوی غیرمالی", sourceText: "بذار ببینم چی میخواستم بگم" })],
  ["expense-colloquial-millions", "ordinary_expense", makeDraft({ type: "expense", amount: 2_000_000, sourceAccount: "مهر", description: "خرید شام", sourceText: "۲ تومن از مهر برای شام دادم" })],
  ["expense-colloquial-thousands", "ordinary_expense", makeDraft({ type: "expense", amount: 300_000, sourceAccount: "بلو", description: "خرید قهوه", sourceText: "سیصد تومن از بلو قهوه گرفتم" })],
];

for (const [id, category, tx] of EXTRA_VARIANTS) {
  if (category === "non_financial") {
    PERSIAN_EVAL_CASES.push({
      id,
      category,
      transcript: tx.sourceText,
      expected: { transactions: [], questions: [], needsClarification: false },
    });
  } else {
    PERSIAN_EVAL_CASES.push({
      id,
      category,
      transcript: tx.sourceText,
      expected: { transactions: [tx], questions: [], needsClarification: false },
    });
  }
}
