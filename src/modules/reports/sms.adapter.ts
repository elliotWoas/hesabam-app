import { getEnv } from "@/lib/env";

export interface SmsSendResult {
  channel: "sms" | "test" | "disabled";
  delivered: boolean;
  providerMessageId?: string;
  error?: string;
}

export interface SmsAdapter {
  send(params: { to: string; message: string }): Promise<SmsSendResult>;
}

/**
 * Safe development/test adapter that records report payloads locally
 * without sending real SMS messages or pretending live delivery occurred.
 */
export class TestSmsAdapter implements SmsAdapter {
  public readonly sentMessages: Array<{ to: string; message: string; at: Date }> = [];

  async send(params: { to: string; message: string }): Promise<SmsSendResult> {
    this.sentMessages.push({
      to: params.to,
      message: params.message,
      at: new Date(),
    });
    return {
      channel: "test",
      delivered: true,
      providerMessageId: `test-${Date.now()}`,
    };
  }
}

export class WebhookSmsAdapter implements SmsAdapter {
  async send(params: { to: string; message: string }): Promise<SmsSendResult> {
    const env = getEnv();
    if (!env.SMS_WEBHOOK_URL || !env.SMS_API_KEY) {
      return {
        channel: "sms",
        delivered: false,
        error: "SMS provider credentials or webhook URL not configured.",
      };
    }

    try {
      const res = await fetch(env.SMS_WEBHOOK_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${env.SMS_API_KEY}`,
        },
        body: JSON.stringify({
          sender: env.SMS_SENDER,
          to: params.to,
          message: params.message,
        }),
        signal: AbortSignal.timeout(10000),
      });

      if (!res.ok) {
        return {
          channel: "sms",
          delivered: false,
          error: `SMS gateway responded with HTTP ${res.status}`,
        };
      }

      return {
        channel: "sms",
        delivered: true,
      };
    } catch (err) {
      return {
        channel: "sms",
        delivered: false,
        error: err instanceof Error ? err.message : "SMS delivery failed",
      };
    }
  }
}

export function getConfiguredSmsAdapter(): SmsAdapter {
  const provider = getEnv().SMS_PROVIDER;
  if (provider === "webhook") {
    return new WebhookSmsAdapter();
  }
  return new TestSmsAdapter();
}
