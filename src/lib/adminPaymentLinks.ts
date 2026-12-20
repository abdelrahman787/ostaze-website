import { supabase } from "@/integrations/supabase/client";

export type PaymentLinkKind = "session" | "igcse_course" | "course" | "custom";

export interface PaymentLinkInput {
  kind: PaymentLinkKind;
  sessionRequestId?: string;
  /** Number of private sessions in one link (session links only). */
  quantity?: number;
  igcseCourseId?: string;
  /** Recorded course (courses.id). */
  courseId?: string;
  /** Custom links: what is being paid for and the EGP amount. */
  itemDescription?: string;
  customAmount?: number;
  /** Registered student paying (not needed with sessionRequestId). */
  studentId?: string;
  /** WhatsApp number for this link; defaults to the student's profile phone. */
  customerPhone?: string;
  /** Optional first session booked with the link (session links only). */
  teacherId?: string;
  subject?: string;
  preferredDate?: string;
  preferredTime?: string;
  note?: string;
  expiresHours?: number;
  sendWhatsapp?: boolean;
}

export interface PaymentLinkResult {
  url: string;
  paymentId: string;
  amount: string;
  expiresAt: string;
  studentId: string | null;
  reused?: boolean;
  sessionRequestId: string | null;
  whatsappError: string | null;
}

/** Admin-only (MFA): the server prices the link and records it in payments. */
export async function createAdminPaymentLink(
  input: PaymentLinkInput,
): Promise<PaymentLinkResult> {
  const { data, error } = await supabase.functions.invoke(
    "admin-payment-link",
    { body: input },
  );
  if (error || typeof data?.url !== "string") {
    let message = "تعذّر إنشاء رابط الدفع";
    const ctx = (error as { context?: Response } | null)?.context;
    if (ctx) {
      try {
        const body = (await ctx.json()) as { error?: string };
        if (body?.error) message = body.error;
      } catch {
        // keep the generic message
      }
    }
    throw new Error(message);
  }
  return data as PaymentLinkResult;
}
