import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import {
  DEBT_DIRECTIONS,
  DEBT_STATUSES,
  type DebtDirection,
  type DebtStatus,
} from "@/types/finance";

export interface DebtDocument extends Document {
  userId: Types.ObjectId;
  direction: DebtDirection;
  counterparty: string;
  originalAmount: number;
  remainingAmount: number;
  dueDate: Date | null;
  status: DebtStatus;
  relatedTransactionId: Types.ObjectId | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const DebtSchema = new Schema<DebtDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    direction: {
      type: String,
      enum: DEBT_DIRECTIONS,
      required: true,
    },
    counterparty: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    originalAmount: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: (v: number) => Number.isSafeInteger(v) && v > 0,
        message: "originalAmount must be a positive safe integer",
      },
    },
    remainingAmount: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: (v: number) => Number.isSafeInteger(v) && v >= 0,
        message: "remainingAmount must be a non-negative safe integer",
      },
    },
    dueDate: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: DEBT_STATUSES,
      default: "open",
    },
    relatedTransactionId: {
      type: Schema.Types.ObjectId,
      ref: "Transaction",
      default: null,
    },
    notes: {
      type: String,
      default: null,
      trim: true,
      maxlength: 300,
    },
  },
  { timestamps: true }
);

DebtSchema.index({ userId: 1, direction: 1, status: 1, dueDate: 1 });

export const DebtModel: Model<DebtDocument> =
  mongoose.models.Debt || mongoose.model<DebtDocument>("Debt", DebtSchema);
