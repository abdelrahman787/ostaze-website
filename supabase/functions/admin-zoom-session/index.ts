// Standalone Zoom session from SalesHub (admin + MFA): not tied to a student or
// tutor account. Schedules a cloud-recorded meeting at a Cairo date/time, stores
// it in zoom_sessions and WhatsApps the student and tutor the same meeting
// invitation. send-session-reminders sends it again an hour before.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { hasAal2, MFA_REQUIRED_MESSAGE } from "../_shared/mfa.ts";
import { sendWapilotText } from "../_shared/wapilot.ts";
import {
  cairoToUtcIso,
  createZoomMeeting,
  hostKeyLine,
  meetingInvite,
} from "../_shared/zoom.ts";

const phone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[^0-9]/g, ""))
  .refine((v) => v === "" || (v.length >= 8 && v.length <= 15), {
    message: "Phone must be 8-15 digits with the country code",
  })
  .optional();

const BodySchema = z
  .object({
    action: z.literal("create"),
    title: z.string().trim().min(2).max(200),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    time: z.string().regex(/^\d{2}:\d{2}$/),
    durationMinutes: z.number().int().min(15).max(300).default(60),
    studentPhone: phone,
    tutorPhone: phone,
    note: z.string().trim().max(500).optional(),
    sendWhatsapp: z.boolean().default(true),
  })
  .strict();

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const errorText = (e: unknown) => {
  const message = e instanceof Error ? e.message : String(e);
  return message.includes("INSTANCE_NOT_FOUND")
    ? "WAPilot: Instance ID غلط (راجع WAPILOT_INSTANCE_ID في Supabase Secrets)"
    : message.slice(0, 200);
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS")
    return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer "))
    return json({ error: "Unauthorized" }, 401);
  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const { data: caller, error: callerError } = await admin.auth.getUser(
    authHeader.slice(7),
  );
  if (callerError || !caller.user) return json({ error: "Unauthorized" }, 401);
  const { data: role } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", caller.user.id)
    .eq("role", "admin")
    .maybeSingle();
  if (!role) return json({ error: "Forbidden" }, 403);
  if (!hasAal2(authHeader)) return json({ error: MFA_REQUIRED_MESSAGE }, 403);

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success)
    return json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      400,
    );
  const body = parsed.data;

  try {
    const startsAt = cairoToUtcIso(body.date, body.time);
    if (new Date(startsAt).getTime() < Date.now() - 5 * 60000)
      return json({ error: "The session time has passed" }, 400);

    const meeting = await createZoomMeeting({
      topic: `OSTAZE - ${body.title}`,
      startTime: startsAt,
      duration: body.durationMinutes,
    });
    if (!meeting.id) throw new Error("Zoom did not return a meeting id");

    const studentPhone = body.studentPhone || null;
    const tutorPhone = body.tutorPhone || null;
    const { data: row, error: insertErr } = await admin
      .from("zoom_sessions")
      .insert({
        title: body.title,
        starts_at: startsAt,
        duration_minutes: body.durationMinutes,
        zoom_meeting_id: meeting.id,
        join_url: meeting.join_url,
        student_phone: studentPhone,
        tutor_phone: tutorPhone,
        note: body.note || null,
        created_by: caller.user.id,
      })
      .select("id")
      .single();
    if (insertErr || !row) throw insertErr ?? new Error("insert failed");

    // One message for both: the tutor and the students join with the same link.
    const invite = meetingInvite({
      title: body.title,
      when: `${body.date} الساعة ${body.time} بتوقيت القاهرة`,
      joinUrl: meeting.join_url,
      meetingId: meeting.id,
      password: meeting.password,
    });
    const whatsappErrors: string[] = [];
    if (body.sendWhatsapp) {
      if (studentPhone) {
        try {
          await sendWapilotText(studentPhone, `محاضرة من أستاذي\n\n${invite}`);
        } catch (e) {
          whatsappErrors.push(`الطالب: ${errorText(e)}`);
        }
      }
      if (tutorPhone) {
        // The tutor joins with the students' link (no host link to expire or
        // clash with a Zoom account on their device). A session starting
        // within the reminder window gets no second tutor message.
        const soon = new Date(startsAt).getTime() - Date.now() < 75 * 60000;
        try {
          await sendWapilotText(
            tutorPhone,
            `محاضرة من أستاذي\n\n${invite}${hostKeyLine()}`,
          );
          // Already has the link close to the start: the reminder won't repeat it.
          if (soon)
            await admin
              .from("zoom_sessions")
              .update({ host_link_sent_at: new Date().toISOString() })
              .eq("id", row.id);
        } catch (e) {
          whatsappErrors.push(`المدرس: ${errorText(e)}`);
        }
      }
    }

    return json({
      id: row.id,
      starts_at: startsAt,
      join_url: meeting.join_url,
      password: meeting.password ?? null,
      whatsappErrors,
    });
  } catch (e) {
    console.error(
      "admin-zoom-session error:",
      e instanceof Error ? e.message : String(e),
    );
    return json({ error: "تعذر إنشاء جلسة Zoom. حاول مرة أخرى." }, 500);
  }
});
