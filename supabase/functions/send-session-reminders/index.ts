import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { sendWapilotText } from "../_shared/wapilot.ts";
import { timingSafeEqual } from "../_shared/security.ts";
import { confirmSession, sessionStart } from "../_shared/sessionConfirm.ts";
import {
  cairoWallClock,
  getZoomMeetingAccess,
  hostKeyLine,
  type ZoomMeetingAccess,
  meetingIdFromJoinUrl,
  meetingInvite,
  openJoinBeforeHost,
  passcodeLine,
} from "../_shared/zoom.ts";

// One Zoom lookup per meeting per run (host link and passcode come together).
const accessCache = new Map<string, Promise<ZoomMeetingAccess | null>>();

/** Fresh host link (Zoom start links expire two hours after issue) and passcode; null if Zoom fails. */
function meetingAccess(meetingId: string | number) {
  const key = String(meetingId);
  if (!accessCache.has(key))
    accessCache.set(
      key,
      getZoomMeetingAccess(meetingId).catch((e) => {
        console.error(
          "Zoom meeting lookup failed:",
          e instanceof Error ? e.message : String(e),
        );
        return null;
      }),
    );
  return accessCache.get(key)!;
}

/** The meeting invitation everyone gets (passcode looked up from Zoom). */
async function inviteFor(m: {
  meetingId: string | number | null;
  joinUrl: string;
  title: string;
  when: string;
}) {
  const id = m.meetingId ?? meetingIdFromJoinUrl(m.joinUrl);
  const access = id ? await meetingAccess(id) : null;
  return meetingInvite({
    title: m.title,
    when: m.when,
    // Zoom's current link: an older copy may carry a stale embedded passcode.
    joinUrl: access?.join_url ?? m.joinUrl,
    meetingId: id,
    password: access?.password,
  });
}

const SOON = "تذكير من أستاذي: عندك محاضرة كمان ساعة تقريبًا.";
const NOW = "المحاضرة بتبدأ دلوقتي.";

async function sendAll(
  messages: { phone: string | null | undefined; text: string }[],
) {
  for (const m of messages) {
    if (!m.phone) continue;
    try {
      await sendWapilotText(m.phone, m.text);
    } catch (e) {
      console.error(
        "reminder WhatsApp failed:",
        e instanceof Error ? e.message : String(e),
      );
    }
  }
}

/** In-app notification to every admin, plus WhatsApp to ADMIN_ALERT_WHATSAPP when set. */
// deno-lint-ignore no-explicit-any
async function alertAdmins(admin: SupabaseClient<any, any, any>, text: string) {
  const { data: admins } = await admin
    .from("user_roles")
    .select("user_id")
    .eq("role", "admin");
  if (admins?.length) {
    const { error } = await admin.from("notifications").insert(
      admins.map((a) => ({
        user_id: a.user_id,
        type: "host_link_failed",
        title: "رابط المضيف ما وصلش للمدرس",
        body: text,
      })),
    );
    if (error) console.error("admin alert notification failed:", error.message);
  }
  await sendAll([{ phone: Deno.env.get("ADMIN_ALERT_WHATSAPP"), text }]);
}

type HostTrack = {
  table: "session_requests" | "zoom_sessions";
  id: string;
  minutesUntil: number;
  tutorPhone: string | null | undefined;
  meetingId: string | number | null;
  joinUrl: string;
  sentAt: string | null;
  alertSentAt: string | null;
  /** e.g. ` في فيزياء الساعة 19:00 (بتوقيت القاهرة)` */
  label: string;
  title: string;
  /** e.g. "2026-10-28 الساعة 20:00 بتوقيت القاهرة" */
  when: string;
};

/** True when Zoom accepted opening the meeting before the host; false on error. */
async function openEarly(meetingId: string | number) {
  try {
    return await openJoinBeforeHost(meetingId);
  } catch (e) {
    console.error(
      "join-before-host update failed:",
      e instanceof Error ? e.message : String(e),
    );
    return false;
  }
}

/**
 * Opens a meeting before the host when it is not already (meetings made
 * before that rule). Meetings that already have it are left untouched: an
 * update can make Zoom issue a new link, and links already shared by hand
 * would then ask for the passcode. After an update the stored link is
 * refreshed from Zoom. False when Zoom refused.
 */
async function ensureOpenEarly(
  // deno-lint-ignore no-explicit-any
  admin: SupabaseClient<any, any, any>,
  t: HostTrack,
): Promise<boolean> {
  const id = t.meetingId!;
  if ((await meetingAccess(id))?.join_before_host) return true;
  if (!(await openEarly(id))) return false;
  accessCache.delete(String(id));
  const fresh = (await meetingAccess(id))?.join_url;
  if (fresh && fresh !== t.joinUrl) {
    const column = t.table === "zoom_sessions" ? "join_url" : "zoom_url";
    await admin.from(t.table).update({ [column]: fresh }).eq("id", t.id);
    console.log("join link refreshed after update:", t.table, t.id);
  }
  return true;
}

/**
 * The tutor's link travels on its own track, sent once from 70 minutes before
 * the start. Tutors join with the students' link: the meeting opens for
 * everyone shortly before the start (a host start link fails whenever the
 * tutor's device is signed in to another Zoom account). A meeting made before
 * that rule is switched first; if Zoom refuses, the tutor gets a fresh host
 * link instead. While both fail it is retried every run (until 15 minutes
 * after the start), and admins are alerted once from 15 minutes before.
 */
async function deliverHostLink(
  // deno-lint-ignore no-explicit-any
  admin: SupabaseClient<any, any, any>,
  t: HostTrack,
): Promise<"sent" | "failed" | null> {
  if (t.sentAt) return null;
  if (t.minutesUntil > 70 || t.minutesUntil < -15) return null;

  // No tutor number (links shared by hand): still open the meeting early.
  if (!t.tutorPhone) {
    if (t.meetingId && (await ensureOpenEarly(admin, t)))
      await admin
        .from(t.table)
        .update({ host_link_sent_at: new Date().toISOString() })
        .eq("id", t.id)
        .is("host_link_sent_at", null);
    return null;
  }

  // Meetings not made by us (a link typed in by an admin): just the link.
  let text: string | null = null;
  if (!t.meetingId)
    text = `تذكير من أستاذي: عندك محاضرة${t.label}.\nرابط Zoom: ${t.joinUrl}`;
  else {
    const access = await meetingAccess(t.meetingId);
    if (await ensureOpenEarly(admin, t))
      text = `${SOON}\n\n${await inviteFor(t)}${hostKeyLine()}`;
    else if (access?.start_url)
      text = `تذكير من أستاذي: عندك محاضرة${t.label}.\nرابط بدء الاجتماع كمضيف (صالح ساعتين): ${access.start_url}${passcodeLine(access.password)}\nالطلاب مش هيدخلوا غير لما تبدأ الاجتماع بالرابط ده.`;
  }
  if (!text) {
    if (t.minutesUntil <= 15 && !t.alertSentAt) {
      await admin
        .from(t.table)
        .update({ host_link_alert_sent_at: new Date().toISOString() })
        .eq("id", t.id);
      await alertAdmins(
        admin,
        `تنبيه: Zoom ما ردّش، فرابط محاضرة${t.label} ما وصلش للمدرس (${t.tutorPhone}). السيستم لسه بيحاول كل 5 دقايق؛ ابعتله رابط المحاضرة بنفسك أو ابدأها من حساب Zoom.`,
      );
    }
    return "failed";
  }

  // Claim the send first so overlapping runs never send it twice.
  const { data: claimed } = await admin
    .from(t.table)
    .update({ host_link_sent_at: new Date().toISOString() })
    .eq("id", t.id)
    .is("host_link_sent_at", null)
    .select("id");
  if (!claimed?.length) return null;
  await sendAll([{ phone: t.tutorPhone, text }]);
  return "sent";
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // Dedicated cron secret stored in public.internal_secrets (service role / cron only).
  const provided = req.headers.get("x-cron-secret") ?? "";
  const { data: secretRow, error: secretErr } = await admin
    .from("internal_secrets")
    .select("value")
    .eq("name", "session_reminders_cron")
    .maybeSingle();
  if (secretErr || !secretRow?.value) {
    console.error("send-session-reminders: cron secret unavailable");
    return json({ error: "Unauthorized" }, 401);
  }
  if (!provided || !timingSafeEqual(provided, secretRow.value))
    return json({ error: "Unauthorized" }, 401);
  // Host links expire: never reuse a lookup from an earlier run of a warm worker.
  accessCache.clear();

  try {
    const today = new Date().toISOString().slice(0, 10);

    // 1) Paid sessions with a tutor that an admin booked or approved (assigned)
    //    get their Zoom link and confirmation; site bookings wait for approval.
    let confirmed = 0;
    const { data: toConfirm } = await admin
      .from("session_requests")
      .select("id")
      .in("status", ["paid_awaiting_assignment", "assigned"])
      .eq("payment_state", "paid")
      .not("teacher_id", "is", null)
      .or("auto_confirm.eq.true,status.eq.assigned")
      .is("zoom_url", null)
      .gte("preferred_date", today)
      .limit(20);
    for (const r of toConfirm || []) {
      try {
        const res = await confirmSession(admin, r.id, null);
        if (!res.already_confirmed) confirmed++;
      } catch (e) {
        console.error(
          "auto-confirm failed:",
          r.id,
          e instanceof Error ? e.message : String(e),
        );
      }
    }

    // 2) Confirmed sessions: the tutor's host link, and WhatsApp reminders.
    const { data: requests, error } = await admin
      .from("session_requests")
      .select(
        "id, student_id, teacher_id, subject, preferred_date, preferred_time, zoom_url, zoom_meeting_id, whatsapp_reminder_1h_sent_at, whatsapp_start_sent_at, host_link_sent_at, host_link_alert_sent_at",
      )
      // Assigned with a manually entered Zoom link counts too.
      .in("status", ["confirmed", "assigned"])
      .not("zoom_url", "is", null)
      .gte("preferred_date", today);
    if (error) throw error;

    const userIds = [
      ...new Set(
        (requests || []).flatMap((r) =>
          [r.student_id, r.teacher_id].filter(Boolean),
        ),
      ),
    ];
    const { data: profiles } = userIds.length
      ? await admin
          .from("profiles")
          .select("user_id, full_name, phone")
          .in("user_id", userIds)
      : { data: [] };
    const profileMap = new Map((profiles || []).map((p) => [p.user_id, p]));
    const now = Date.now();
    let oneHour = 0;
    let start = 0;
    let hostSent = 0;
    let hostFailed = 0;
    const countHost = (r: "sent" | "failed" | null) => {
      if (r === "sent") hostSent++;
      else if (r === "failed") hostFailed++;
    };

    for (const request of requests || []) {
      if (!request.preferred_date || !request.preferred_time) continue;
      const startsAt = new Date(
        sessionStart(request.preferred_date, request.preferred_time),
      ).getTime();
      const minutesUntil = (startsAt - now) / 60000;
      const student = profileMap.get(request.student_id);
      const tutor = request.teacher_id
        ? profileMap.get(request.teacher_id)
        : undefined;
      const at = String(request.preferred_time).slice(0, 5);
      const what = request.subject ? ` في ${request.subject}` : "";

      countHost(
        await deliverHostLink(admin, {
          table: "session_requests",
          id: request.id,
          minutesUntil,
          tutorPhone: tutor?.phone,
          meetingId: request.zoom_meeting_id,
          joinUrl: request.zoom_url!,
          sentAt: request.host_link_sent_at,
          alertSentAt: request.host_link_alert_sent_at,
          label: `${what} الساعة ${at} (بتوقيت القاهرة)`,
          title: request.subject || "محاضرة خاصة",
          when: `${request.preferred_date} الساعة ${at} بتوقيت القاهرة`,
        }),
      );

      if (!student?.phone && !tutor?.phone) continue;
      let kind: "one_hour" | "start" | null = null;
      // One hour before (or right away when confirmed later than that).
      if (
        minutesUntil > 15 &&
        minutesUntil <= 70 &&
        !request.whatsapp_reminder_1h_sent_at
      )
        kind = "one_hour";
      else if (
        minutesUntil >= -5 &&
        minutesUntil <= 15 &&
        !request.whatsapp_start_sent_at
      )
        kind = "start";
      if (!kind) continue;

      // Mark first so a WhatsApp hiccup never repeats the message every 5 minutes.
      await admin
        .from("session_requests")
        .update(
          kind === "one_hour"
            ? { whatsapp_reminder_1h_sent_at: new Date().toISOString() }
            : { whatsapp_start_sent_at: new Date().toISOString() },
        )
        .eq("id", request.id);
      const invite = await inviteFor({
        meetingId: request.zoom_meeting_id,
        joinUrl: request.zoom_url!,
        title: request.subject || "محاضرة خاصة",
        when: `${request.preferred_date} الساعة ${at} بتوقيت القاهرة`,
      });
      // The tutor's one-hour message is the tutor track above.
      await sendAll(
        kind === "one_hour"
          ? [{ phone: student?.phone, text: `${SOON}\n\n${invite}` }]
          : [
              { phone: student?.phone, text: `${NOW}\n\n${invite}` },
              {
                phone: request.host_link_sent_at ? tutor?.phone : null,
                text: `${NOW}\n\n${invite}`,
              },
            ],
      );
      if (kind === "one_hour") oneHour++;
      else start++;
    }

    // 3) Standalone Zoom sessions from SalesHub (phones only, no accounts).
    const { data: standalone, error: zsErr } = await admin
      .from("zoom_sessions")
      .select(
        "id, title, starts_at, zoom_meeting_id, join_url, student_phone, tutor_phone, reminder_1h_sent_at, start_sent_at, host_link_sent_at, host_link_alert_sent_at",
      )
      .gte("starts_at", new Date(now - 20 * 60000).toISOString())
      .lte("starts_at", new Date(now + 75 * 60000).toISOString());
    if (zsErr) throw zsErr;
    for (const z of standalone || []) {
      const minutesUntil = (new Date(z.starts_at).getTime() - now) / 60000;
      const at = cairoWallClock(z.starts_at).time;

      countHost(
        await deliverHostLink(admin, {
          table: "zoom_sessions",
          id: z.id,
          minutesUntil,
          tutorPhone: z.tutor_phone,
          meetingId: z.zoom_meeting_id,
          joinUrl: z.join_url,
          sentAt: z.host_link_sent_at,
          alertSentAt: z.host_link_alert_sent_at,
          label: ` "${z.title}" الساعة ${at} (بتوقيت القاهرة)`,
          title: z.title,
          when: `${cairoWallClock(z.starts_at).date} الساعة ${at} بتوقيت القاهرة`,
        }),
      );

      let kind: "one_hour" | "start" | null = null;
      if (minutesUntil > 15 && minutesUntil <= 70 && !z.reminder_1h_sent_at)
        kind = "one_hour";
      else if (minutesUntil >= -5 && minutesUntil <= 15 && !z.start_sent_at)
        kind = "start";
      if (!kind) continue;
      await admin
        .from("zoom_sessions")
        .update(
          kind === "one_hour"
            ? { reminder_1h_sent_at: new Date().toISOString() }
            : { start_sent_at: new Date().toISOString() },
        )
        .eq("id", z.id);
      const invite = await inviteFor({
        meetingId: z.zoom_meeting_id,
        joinUrl: z.join_url,
        title: z.title,
        when: `${cairoWallClock(z.starts_at).date} الساعة ${at} بتوقيت القاهرة`,
      });
      await sendAll([
        {
          phone: z.student_phone,
          text: `${kind === "one_hour" ? SOON : NOW}\n\n${invite}`,
        },
        {
          phone: kind === "start" && z.host_link_sent_at ? z.tutor_phone : null,
          text: `${NOW}\n\n${invite}`,
        },
      ]);
      if (kind === "one_hour") oneHour++;
      else start++;
    }

    // Counts only — no internal request IDs in the response.
    return json({
      success: true,
      confirmed,
      sent: { one_hour: oneHour, start, host_link: hostSent },
      host_link_failed: hostFailed,
    });
  } catch (error) {
    console.error(
      "send-session-reminders error:",
      error instanceof Error ? error.message : String(error),
    );
    return json({ success: false }, 500);
  }
});
