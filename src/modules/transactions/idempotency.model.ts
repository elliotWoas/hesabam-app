import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export interface IdempotencyDocument extends Document {
  userId: Types.ObjectId;
  key: string;
  payloadHash: string;
  batchId: string;
  transactionIds: Types.ObjectId[];
  createdAt: Date;
}

const IdempotencySchema = new Schema<IdempotencyDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    key: {
      type: String,
      required: true,
      trim: true,
      maxlength: 128,
    },
    payloadHash: {
      type: String,
      required: true,
    },
    batchId: {
      type: String,
      required: true,
    },
    transactionIds: {
      type: [Schema.Types.ObjectId],
      default: [],
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { versionKey: false }
);

IdempotencySchema.index({ userId: 1, key: 1 }, { unique: true });

export const IdempotencyModel: Model<IdempotencyDocument> =
  mongoose.models.IdempotencyRecord ||
  mongoose.model<IdempotencyDocument>("IdempotencyRecord", IdempotencySchema);
