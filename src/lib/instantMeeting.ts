import { supabase } from "@/integrations/supabase/client";

export interface InstantMeetingResult {
  success: boolean;
  meeting_id?: number | null;
  host_link?: string | null;
  guest_link?: string;
  passcode?: string | null;
  created_at?: string;
  error?: string;
}

/** Admin/moderator instant Zoom meeting (Supabase function zoom-instant-meeting). */
export async function createInstantMeeting(): Promise<InstantMeetingResult> {
  const { data, error } = await supabase.functions.invoke(
    "zoom-instant-meeting",
    { body: {} },
  );
  if (data?.success) return data as InstantMeetingResult;
  let message = "تعذر إنشاء الاجتماع.";
  const ctx = (error as { context?: Response } | null)?.context;
  if (ctx) {
    try {
      const body = (await ctx.json()) as { error?: string };
      if (body?.error) message = body.error;
    } catch {
      // keep the generic message
    }
  }
  return { success: false, error: message };
}
