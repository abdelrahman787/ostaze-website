// Zoom cloud recordings -> Google Drive. The webhook registers each MP4 of a
// session we scheduled (session_requests / zoom_sessions); processRecordings
// streams it to Drive in resumable chunks, resuming across runs when a run's
// time budget ends, then shares it by link, notifies the student and tutor
// (standalone sessions: WhatsApp to the student) and moves the Zoom copy to
// Zoom's trash (recoverable for 30 days) to free the Pro cloud storage.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import {
  driveAccessToken,
  ensureFolder,
  rootFolder,
  shareByLink,
  startResumableUpload,
  uploadChunk,
  uploadedOffset,
} from "./googleDrive.ts";
import { cairoWallClock, getZoomAccessToken } from "./zoom.ts";
import { sendWapilotText } from "./wapilot.ts";

// deno-lint-ignore no-explicit-any
type Admin = SupabaseClient<any, any, any>;

/** Drive needs chunks in multiples of 256 KiB; 16 MiB keeps memory low. */
const CHUNK = 16 * 1024 * 1024;
const MAX_ATTEMPTS = 8;
/** Another run is considered active while it touched the row this recently. */
const ACTIVE_MS = 150_000;

const PREFERRED_TYPES = [
  "shared_screen_with_speaker_view",
  "shared_screen_with_speaker_view(CC)",
  "speaker_view",
  "active_speaker",
  "shared_screen_with_gallery_view",
  "gallery_view",
  "shared_screen",
];

interface ZoomRecordingFile {
  id: string;
  file_type?: string;
  file_size?: number;
  recording_type?: string;
  recording_start?: string;
  download_url?: string;
  status?: string;
}

interface RecordingRow {
  id: string;
  session_request_id: string | null;
  zoom_session_id: string | null;
  zoom_meeting_uuid: string;
  zoom_recording_id: string;
  download_url: string;
  download_token: string | null;
  title: string;
  recorded_at: string | null;
  file_size: number | null;
  status: string;
  drive_url: string | null;
  upload_session_url: string | null;
  attempts: number;
  notified_at: string | null;
  updated_at: string;
  created_at: string;
}

/** Saves one row per MP4 of the meeting's best recording type; returns how many. */
export async function registerRecording(
  admin: Admin,
  object: {
    id: number | string;
    uuid: string;
    recording_files?: ZoomRecordingFile[];
  },
  /** payload.download_token from recording.completed (valid 24 hours). */
  downloadToken?: string,
): Promise<number> {
  const meetingId = Number(object.id);
  const files = (object.recording_files ?? []).filter(
    (f) =>
      f.file_type === "MP4" &&
      (f.status ?? "completed") === "completed" &&
      f.download_url &&
      f.id,
  );
  if (!files.length) return 0;
  const type =
    PREFERRED_TYPES.find((t) => files.some((f) => f.recording_type === t)) ??
    files[0].recording_type;
  const chosen = files
    .filter((f) => f.recording_type === type)
    .sort((a, b) =>
      String(a.recording_start).localeCompare(String(b.recording_start)),
    );

  const { data: sr } = await admin
    .from("session_requests")
    .select("id, subject, preferred_date, preferred_time, student_id")
    .eq("zoom_meeting_id", meetingId)
    .limit(1)
    .maybeSingle();
  const { data: zs } = sr
    ? { data: null }
    : await admin
        .from("zoom_sessions")
        .select("id, title, starts_at")
        .eq("zoom_meeting_id", meetingId)
        .limit(1)
        .maybeSingle();
  // Instant meetings and meetings made outside the site are not stored.
  if (!sr && !zs) return 0;

  let base: string;
  if (sr) {
    const { data: student } = await admin
      .from("profiles")
      .select("full_name")
      .eq("user_id", sr.student_id)
      .maybeSingle();
    base = [
      `${sr.preferred_date ?? ""} ${String(sr.preferred_time ?? "").slice(0, 5)}`.trim(),
      sr.subject || "حصة",
      student?.full_name || "",
    ]
      .filter(Boolean)
      .join(" - ");
  } else {
    const when = cairoWallClock(zs!.starts_at);
    base = `${when.date} ${when.time} - ${zs!.title}`;
  }

  const rows = chosen.map((f, i) => ({
    session_request_id: sr?.id ?? null,
    zoom_session_id: zs?.id ?? null,
    zoom_meeting_id: meetingId,
    zoom_meeting_uuid: object.uuid,
    zoom_recording_id: f.id,
    download_url: f.download_url!,
    download_token: downloadToken ?? null,
    title: chosen.length > 1 ? `${base} (جزء ${i + 1})` : base,
    recorded_at: f.recording_start ?? null,
    file_size: f.file_size ?? null,
  }));
  const { error } = await admin
    .from("lecture_recordings")
    .upsert(rows, { onConflict: "zoom_recording_id", ignoreDuplicates: true });
  if (error) throw error;
  return rows.length;
}

const fileName = (row: RecordingRow) =>
  `${row.title.replace(/[\\/:*?"<>|]+/g, "-").slice(0, 180)}.mp4`;

const errText = (e: unknown) =>
  (e instanceof Error ? e.message : String(e)).slice(0, 500);

/** Uploads waiting recordings until the time budget runs out. */
export async function processRecordings(admin: Admin, budgetMs = 110_000) {
  const deadline = Date.now() + budgetMs;
  const summary = { done: 0, paused: 0, failed: 0, skipped: 0 };
  const { data: rows, error } = await admin
    .from("lecture_recordings")
    .select(
      "id, session_request_id, zoom_session_id, zoom_meeting_uuid, zoom_recording_id, download_url, download_token, title, recorded_at, file_size, status, drive_url, upload_session_url, attempts, notified_at, updated_at, created_at",
    )
    .in("status", ["pending", "uploading"])
    .lt("attempts", MAX_ATTEMPTS)
    .order("created_at", { ascending: true })
    .limit(10);
  if (error) throw error;

  for (const row of (rows ?? []) as RecordingRow[]) {
    if (Date.now() > deadline - 10_000) break;
    if (
      row.status === "uploading" &&
      Date.now() - new Date(row.updated_at).getTime() < ACTIVE_MS
    ) {
      summary.skipped++;
      continue;
    }
    // Claim the row (optimistic: nobody touched it since we read it).
    const { data: claimed } = await admin
      .from("lecture_recordings")
      .update({ status: "uploading", updated_at: new Date().toISOString() })
      .eq("id", row.id)
      .eq("updated_at", row.updated_at)
      .select("id");
    if (!claimed?.length) {
      summary.skipped++;
      continue;
    }
    try {
      const result = await uploadOne(admin, row, deadline);
      summary[result]++;
    } catch (e) {
      const attempts = row.attempts + 1;
      const failed = attempts >= MAX_ATTEMPTS;
      console.error("recording upload failed:", row.id, errText(e));
      await admin
        .from("lecture_recordings")
        .update({
          attempts,
          status: failed ? "failed" : "pending",
          last_error: errText(e),
          updated_at: new Date().toISOString(),
        })
        .eq("id", row.id);
      if (failed) {
        summary.failed++;
        await notifyAdmins(
          admin,
          "تسجيل محاضرة ما اترفعش على Drive",
          `${row.title}: ${errText(e).slice(0, 200)}. راجعه من «فحص واتساب و Zoom».`,
        );
      }
    }
  }
  return summary;
}

async function uploadOne(
  admin: Admin,
  row: RecordingRow,
  deadline: number,
): Promise<"done" | "paused"> {
  const total = Number(row.file_size);
  if (!total) throw new Error("Zoom did not report the file size.");
  const touch = (patch: Record<string, unknown> = {}) =>
    admin
      .from("lecture_recordings")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", row.id);

  const gToken = await driveAccessToken(admin);
  let sessionUrl = row.upload_session_url;
  let offset = 0;
  if (sessionUrl) {
    try {
      const st = await uploadedOffset(sessionUrl, total);
      if (st.fileId) return await finish(admin, row, gToken, st.fileId);
      offset = st.offset;
    } catch {
      sessionUrl = null; // expired session: start over
    }
  }
  if (!sessionUrl) {
    const root = await rootFolder(admin, gToken);
    const month = (row.recorded_at ?? row.created_at).slice(0, 7);
    const folder = await ensureFolder(gToken, month, root);
    sessionUrl = await startResumableUpload(gToken, {
      name: fileName(row),
      parentId: folder,
      size: total,
      mimeType: "video/mp4",
    });
    offset = 0;
    await touch({ upload_session_url: sessionUrl, uploaded_bytes: 0 });
  }

  // The webhook's link works with its own 24-hour download token only (Zoom
  // rejects the app's OAuth token there); otherwise take a fresh link from
  // the meeting's recordings API and send the app token with it.
  const headers: Record<string, string> = offset
    ? { Range: `bytes=${offset}-` }
    : {};
  let url: string;
  const tokenFresh =
    row.download_token &&
    Date.now() - new Date(row.created_at).getTime() < 23 * 3600_000;
  if (tokenFresh)
    url = `${row.download_url}${row.download_url.includes("?") ? "&" : "?"}access_token=${encodeURIComponent(row.download_token!)}`;
  else {
    const zToken = await getZoomAccessToken();
    url = await freshDownloadUrl(zToken, row);
    headers.Authorization = `Bearer ${zToken}`;
  }
  const res = await fetch(url, { headers });
  if (!res.ok || !res.body)
    throw new Error(`Zoom download failed (${res.status}).`);
  // Without range support the stream starts at 0: skip what Drive already has.
  let skip = offset > 0 && res.status === 200 ? offset : 0;

  const reader = res.body.getReader();
  const buf = new Uint8Array(CHUNK);
  let fill = 0;
  let fileId: string | undefined;
  const flush = async () => {
    const r = await uploadChunk(sessionUrl!, buf.subarray(0, fill), offset, total);
    if (r.fileId) fileId = r.fileId;
    else if (r.offset !== offset + fill)
      throw new Error("Drive stored part of a chunk; resuming next run.");
    offset = r.offset;
    fill = 0;
    await touch({ uploaded_bytes: offset });
  };

  try {
    while (!fileId) {
      const { done, value } = await reader.read();
      if (done) break;
      let v = value;
      if (skip) {
        if (v.byteLength <= skip) {
          skip -= v.byteLength;
          continue;
        }
        v = v.subarray(skip);
        skip = 0;
      }
      let pos = 0;
      while (pos < v.byteLength) {
        const n = Math.min(CHUNK - fill, v.byteLength - pos);
        buf.set(v.subarray(pos, pos + n), fill);
        fill += n;
        pos += n;
        if (fill === CHUNK) {
          await flush();
          if (fileId) break;
          if (Date.now() > deadline) {
            await reader.cancel();
            return "paused";
          }
        }
      }
    }
    if (!fileId && fill > 0) await flush();
  } finally {
    reader.releaseLock?.();
  }
  if (!fileId) throw new Error("Zoom file ended before the expected size.");
  return await finish(admin, row, gToken, fileId);
}

async function freshDownloadUrl(zToken: string, row: RecordingRow) {
  const res = await fetch(
    `https://api.zoom.us/v2/meetings/${zoomUuid(row.zoom_meeting_uuid)}/recordings`,
    { headers: { Authorization: `Bearer ${zToken}` } },
  );
  const raw = await res.text();
  if (!res.ok)
    throw new Error(`Zoom recordings lookup failed (${res.status}): ${raw.slice(0, 200)}`);
  const files = (JSON.parse(raw) as { recording_files?: ZoomRecordingFile[] })
    .recording_files;
  const file = files?.find((f) => f.id === row.zoom_recording_id);
  if (!file?.download_url)
    throw new Error("The recording is no longer on Zoom.");
  return file.download_url;
}

async function finish(
  admin: Admin,
  row: RecordingRow,
  gToken: string,
  fileId: string,
): Promise<"done"> {
  const driveUrl = await shareByLink(gToken, fileId);
  await admin
    .from("lecture_recordings")
    .update({
      status: "done",
      drive_file_id: fileId,
      drive_url: driveUrl,
      uploaded_bytes: row.file_size,
      upload_session_url: null,
      last_error: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", row.id);
  await notify(admin, row.id, driveUrl);
  await trashZoomCopy(admin, row.zoom_meeting_uuid);
  return "done";
}

async function notify(admin: Admin, id: string, driveUrl: string) {
  // Claim first so a retry never notifies twice.
  const { data: claimed } = await admin
    .from("lecture_recordings")
    .update({ notified_at: new Date().toISOString() })
    .eq("id", id)
    .is("notified_at", null)
    .select("title, session_request_id, zoom_session_id");
  const rec = claimed?.[0];
  if (!rec) return;
  try {
    if (rec.session_request_id) {
      const { data: sr } = await admin
        .from("session_requests")
        .select("student_id, teacher_id")
        .eq("id", rec.session_request_id)
        .maybeSingle();
      const users = [sr?.student_id, sr?.teacher_id].filter(Boolean);
      if (users.length)
        await admin.from("notifications").insert(
          users.map((user_id) => ({
            user_id,
            type: "recording_ready",
            title: "تسجيل المحاضرة جاهز",
            body: `${rec.title}. تلاقيه في قسم المحاضرات.`,
          })),
        );
    } else if (rec.zoom_session_id) {
      const { data: zs } = await admin
        .from("zoom_sessions")
        .select("student_phone, title")
        .eq("id", rec.zoom_session_id)
        .maybeSingle();
      if (zs?.student_phone)
        await sendWapilotText(
          zs.student_phone,
          `تسجيل محاضرة "${zs.title}" من أستاذي جاهز:\n${driveUrl}`,
        );
    }
  } catch (e) {
    console.error("recording notification failed:", errText(e));
  }
}

/** Zoom path ids: a meeting UUID starting with "/" or holding "//" is double-encoded. */
const zoomUuid = (uuid: string) =>
  uuid.startsWith("/") || uuid.includes("//")
    ? encodeURIComponent(encodeURIComponent(uuid))
    : encodeURIComponent(uuid);

async function trashZoomCopy(admin: Admin, meetingUuid: string) {
  if (Deno.env.get("ZOOM_TRASH_AFTER_UPLOAD") === "false") return;
  const { data: rows } = await admin
    .from("lecture_recordings")
    .select("status, zoom_trashed_at")
    .eq("zoom_meeting_uuid", meetingUuid);
  if (!rows?.length || rows.some((r) => r.status !== "done" || r.zoom_trashed_at))
    return;
  try {
    const token = await getZoomAccessToken();
    const res = await fetch(
      `https://api.zoom.us/v2/meetings/${zoomUuid(meetingUuid)}/recordings?action=trash`,
      { method: "DELETE", headers: { Authorization: `Bearer ${token}` } },
    );
    await res.body?.cancel();
    if (!res.ok && res.status !== 404)
      throw new Error(`Zoom trash failed (${res.status})`);
    await admin
      .from("lecture_recordings")
      .update({ zoom_trashed_at: new Date().toISOString() })
      .eq("zoom_meeting_uuid", meetingUuid);
  } catch (e) {
    // Not fatal: the recording is safe on Drive; Zoom storage just stays used.
    console.error("zoom trash failed:", errText(e));
  }
}

async function notifyAdmins(admin: Admin, title: string, body: string) {
  const { data: admins } = await admin
    .from("user_roles")
    .select("user_id")
    .eq("role", "admin");
  if (!admins?.length) return;
  await admin.from("notifications").insert(
    admins.map((a) => ({
      user_id: a.user_id,
      type: "recording_failed",
      title,
      body,
    })),
  );
}
