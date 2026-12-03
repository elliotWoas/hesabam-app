import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface UserDocument extends Document {
  email: string;
  name: string;
  passwordHash: string;
  phone: string | null;
  accountantPhone: string | null;
  weeklyReportEnabled: boolean;
  weeklyReportRecipient: "self" | "accountant" | "both";
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<UserDocument>(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 160,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    passwordHash: {
      type: String,
      required: true,
    },
    phone: {
      type: String,
      default: null,
      trim: true,
      maxlength: 24,
    },
    accountantPhone: {
      type: String,
      default: null,
      trim: true,
      maxlength: 24,
    },
    weeklyReportEnabled: {
      type: Boolean,
      default: false,
    },
    weeklyReportRecipient: {
      type: String,
      enum: ["self", "accountant", "both"],
      default: "self",
    },
  },
  { timestamps: true }
);

export const UserModel: Model<UserDocument> =
  mongoose.models.User || mongoose.model<UserDocument>("User", UserSchema);
