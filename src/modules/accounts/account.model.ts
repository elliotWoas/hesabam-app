import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import { ACCOUNT_TYPES, type AccountType } from "@/types/finance";

export interface AccountDocument extends Document {
  userId: Types.ObjectId;
  name: string;
  normalizedName: string;
  aliases: string[];
  type: AccountType;
  openingBalance: number | null;
  isArchived: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const AccountSchema = new Schema<AccountDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    normalizedName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    aliases: {
      type: [String],
      default: [],
    },
    type: {
      type: String,
      enum: ACCOUNT_TYPES,
      default: "bank",
    },
    openingBalance: {
      type: Number,
      default: null,
      validate: {
        validator: (v: number | null) => v === null || Number.isSafeInteger(v),
        message: "openingBalance must be a safe integer or null",
      },
    },
    isArchived: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

AccountSchema.index({ userId: 1, normalizedName: 1 }, { unique: true });
AccountSchema.index({ userId: 1, isArchived: 1 });

export const AccountModel: Model<AccountDocument> =
  mongoose.models.Account ||
  mongoose.model<AccountDocument>("Account", AccountSchema);
