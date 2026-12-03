import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import {
  CONFIRMED_TRANSACTION_TYPES,
  CURRENCY_TOMAN,
  type ConfirmedTransactionType,
} from "@/types/finance";

export interface TransactionDocument extends Document {
  userId: Types.ObjectId;
  type: ConfirmedTransactionType;
  amount: number;
  currency: typeof CURRENCY_TOMAN;
  sourceAccountId: Types.ObjectId | null;
  destinationAccountId: Types.ObjectId | null;
  category: string | null;
  description: string;
  counterparty: string | null;
  occurredAt: Date;
  dueDate: Date | null;
  relatedDebtId: Types.ObjectId | null;
  batchId: string;
  idempotencyKey: string;
  createdAt: Date;
  updatedAt: Date;
}

const TransactionSchema = new Schema<TransactionDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: CONFIRMED_TRANSACTION_TYPES,
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: (v: number) => Number.isSafeInteger(v) && v > 0,
        message: "amount must be a positive safe integer in Toman",
      },
    },
    currency: {
      type: String,
      enum: [CURRENCY_TOMAN],
      default: CURRENCY_TOMAN,
      required: true,
    },
    sourceAccountId: {
      type: Schema.Types.ObjectId,
      ref: "Account",
      default: null,
    },
    destinationAccountId: {
      type: Schema.Types.ObjectId,
      ref: "Account",
      default: null,
    },
    category: {
      type: String,
      default: null,
      trim: true,
      maxlength: 60,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 240,
    },
    counterparty: {
      type: String,
      default: null,
      trim: true,
      maxlength: 120,
    },
    occurredAt: {
      type: Date,
      required: true,
    },
    dueDate: {
      type: Date,
      default: null,
    },
    relatedDebtId: {
      type: Schema.Types.ObjectId,
      ref: "Debt",
      default: null,
    },
    batchId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 64,
    },
    idempotencyKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 128,
    },
  },
  { timestamps: true }
);

TransactionSchema.index({ userId: 1, occurredAt: -1, createdAt: -1 });
TransactionSchema.index({ userId: 1, batchId: 1 });
TransactionSchema.index({ userId: 1, relatedDebtId: 1 });

export const TransactionModel: Model<TransactionDocument> =
  mongoose.models.Transaction ||
  mongoose.model<TransactionDocument>("Transaction", TransactionSchema);
