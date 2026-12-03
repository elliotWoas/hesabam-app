import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export interface WeeklyReportSummarySnapshot {
  ordinaryIncome: number;
  ordinaryExpense: number;
  borrowedTotal: number;
  lentTotal: number;
  debtRepaymentsTotal: number;
  receivableRepaymentsTotal: number;
  outstandingDebtTotal: number;
  outstandingReceivableTotal: number;
  upcomingDueCount: number;
}

export interface WeeklyReportDocument extends Document {
  userId: Types.ObjectId;
  periodKey: string;
  periodStart: Date;
  periodEnd: Date;
  reportType: "weekly_wednesday";
  deliveryChannel: "sms" | "test" | "disabled";
  recipientPhone: string | null;
  status: "pending" | "sent" | "failed" | "skipped";
  attemptCount: number;
  summary: WeeklyReportSummarySnapshot;
  messagePreview: string;
  errorMessage: string | null;
  sentAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const WeeklyReportSchema = new Schema<WeeklyReportDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    periodKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 40,
    },
    periodStart: { type: Date, required: true },
    periodEnd: { type: Date, required: true },
    reportType: {
      type: String,
      enum: ["weekly_wednesday"],
      default: "weekly_wednesday",
    },
    deliveryChannel: {
      type: String,
      enum: ["sms", "test", "disabled"],
      required: true,
    },
    recipientPhone: { type: String, default: null },
    status: {
      type: String,
      enum: ["pending", "sent", "failed", "skipped"],
      default: "pending",
    },
    attemptCount: { type: Number, default: 0 },
    summary: {
      ordinaryIncome: { type: Number, required: true },
      ordinaryExpense: { type: Number, required: true },
      borrowedTotal: { type: Number, required: true },
      lentTotal: { type: Number, required: true },
      debtRepaymentsTotal: { type: Number, required: true },
      receivableRepaymentsTotal: { type: Number, required: true },
      outstandingDebtTotal: { type: Number, required: true },
      outstandingReceivableTotal: { type: Number, required: true },
      upcomingDueCount: { type: Number, required: true },
    },
    messagePreview: { type: String, default: "" },
    errorMessage: { type: String, default: null },
    sentAt: { type: Date, default: null },
  },
  { timestamps: true }
);

WeeklyReportSchema.index(
  { userId: 1, periodKey: 1, reportType: 1 },
  { unique: true }
);

export const WeeklyReportModel: Model<WeeklyReportDocument> =
  mongoose.models.WeeklyReport ||
  mongoose.model<WeeklyReportDocument>("WeeklyReport", WeeklyReportSchema);
