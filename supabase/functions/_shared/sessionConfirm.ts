// Confirms a paid session that has a tutor: schedules its Zoom meeting at the
// session time, marks it confirmed and saves the link (shown in bookings).
// Used by the admin approve/confirm buttons in SalesHub, the payment webhook and
// the 5-minute reminders sweep (both only for admin-made or admin-approved bookings).
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { cairoToUtcIso, createZoomMeeting } from "./zoom.ts";

export interface ConfirmResult {
  zoom_url: string;
  already_confirmed: boolean;
  whatsapp_error: string | null;
}

/** Session start (UTC ISO); dates and times are entered in Cairo time. */
export function sessionStart(date: string | null, time: string | null): string {
  return cairoToUtcIso(
    date || new Date().toISOString().slice(0, 10),
    String(time || "09:00").slice(0, 5),
  );
}

export async function confirmSession(
  // deno-lint-ignore no-explicit-any
  admin: SupabaseClient<any, any, any>,
  requestId: string,
  assignedBy: string | null,
): Promise<ConfirmResult> {
  const { data: request, error } = await admin
    .from("session_requests")
    .select(
      "id, student_id, teacher_id, subject, preferred_date, preferred_time, status, zoom_url",
    )
    .eq("id", requestId)
    .single();
  if (error || !request) throw new Error("Session request not found.");
  if (!request.teacher_id)
    throw new Error("Assign a teacher before confirming the request.");
  if (request.status === "confirmed" && request.zoom_url)
    return {
      zoom_url: request.zoom_url,
      already_confirmed: true,
      whatsapp_error: null,
    };
  if (
    ["cancelled", "rejected", "completed", "pending_payment"].includes(
      request.status,
    )
  )
    throw new Error(
      `Session cannot be confirmed from status ${request.status}.`,
    );

  const meeting = await createZoomMeeting({
    topic: `OSTAZE - ${request.subject || "Private session"}`,
    startTime: sessionStart(request.preferred_date, request.preferred_time),
    duration: 60,
  });

  // Only the first confirmation wins (admin click, webhook and sweep may race).
  const { data: updated, error: updateError } = await admin
    .from("session_requests")
    .update({
      status: "confirmed",
      zoom_url: meeting.join_url,
      zoom_meeting_id: meeting.id ?? null,
      ...(assignedBy ? { assigned_by: assignedBy } : {}),
    })
    .eq("id", requestId)
    .is("zoom_url", null)
    .select("id");
  if (updateError) throw updateError;
  if (!updated?.length) {
    const { data: current } = await admin
      .from("session_requests")
      .select("zoom_url")
      .eq("id", requestId)
      .single();
    return {
      zoom_url: current?.zoom_url ?? meeting.join_url,
      already_confirmed: true,
      whatsapp_error: null,
    };
  }

  // The link shows in the student's and tutor's bookings right away; the
  // WhatsApp message with the link goes out an hour before (send-session-reminders).
  const when =
    `${request.preferred_date ?? ""} ${String(request.preferred_time ?? "").slice(0, 5)}`.trim();
  const { error: notifyError } = await admin.from("notifications").insert(
    [request.student_id, request.teacher_id].map((user_id) => ({
      user_id,
      type: "session_confirmed",
      title: "تم تأكيد المحاضرة",
      body: `${request.subject ? `${request.subject} — ` : ""}${when}. رابط Zoom موجود في حجوزاتك، وهيوصلك تذكير واتساب قبلها بساعة.`,
    })),
  );
  if (notifyError)
    console.error("confirmation notification failed:", notifyError.message);

  return {
    zoom_url: meeting.join_url,
    already_confirmed: false,
    whatsapp_error: null,
  };
}
