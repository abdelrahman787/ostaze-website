export async function getZoomAccessToken(): Promise<string> {
  const accountId = Deno.env.get("ZOOM_ACCOUNT_ID");
  const clientId = Deno.env.get("ZOOM_CLIENT_ID");
  const clientSecret = Deno.env.get("ZOOM_CLIENT_SECRET");
  if (!accountId || !clientId || !clientSecret)
    throw new Error("Missing Zoom credentials in environment.");

  const response = await fetch(
    `https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(accountId)}`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
    },
  );
  const raw = await response.text();
  if (!response.ok)
    throw new Error(`Zoom token request failed (${response.status}): ${raw}`);
  const payload = JSON.parse(raw) as { access_token?: string };
  if (!payload.access_token)
    throw new Error("Zoom did not return an access token.");
  return payload.access_token;
}

/** Minutes before the start time when the join link opens for everyone. */
export const JOIN_EARLY_MINUTES = 5;

/**
 * Session meetings: scheduled and cloud-recorded from the start. The tutor
 * joins with the same link as the students (a host start link fails whenever
 * the tutor's device is signed in to another Zoom account), so the meeting
 * opens for everyone JOIN_EARLY_MINUTES before the start, with no approval.
 */
const SESSION_SETTINGS = {
  host_video: true,
  participant_video: true,
  join_before_host: true,
  jbh_time: JOIN_EARLY_MINUTES,
  waiting_room: false,
  approval_type: 2,
  meeting_authentication: false,
  // Zoom Pro: record to the cloud automatically when the meeting starts.
  auto_recording: "cloud",
};

export async function createZoomMeeting(input: {
  topic: string;
  /** UTC ISO start time (see cairoToUtcIso). */
  startTime: string;
  duration?: number;
}): Promise<{
  join_url: string;
  start_url?: string;
  password?: string;
  id?: number;
  start_time?: string;
}> {
  const accessToken = await getZoomAccessToken();
  const response = await fetch("https://api.zoom.us/v2/users/me/meetings", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      topic: input.topic,
      type: 2,
      start_time: new Date(input.startTime)
        .toISOString()
        .replace(/\.\d{3}Z$/, "Z"),
      duration: input.duration || 60,
      timezone: "Africa/Cairo",
      settings: SESSION_SETTINGS,
    }),
  });
  const raw = await response.text();
  if (!response.ok)
    throw new Error(`Zoom create meeting failed (${response.status}): ${raw}`);
  const meeting = JSON.parse(raw) as {
    join_url?: string;
    start_url?: string;
    password?: string;
    id?: number;
    start_time?: string;
  };
  if (!meeting.join_url) throw new Error("Zoom did not return a join URL.");
  return {
    join_url: meeting.join_url,
    start_url: meeting.start_url,
    password: meeting.password,
    id: meeting.id,
    start_time: meeting.start_time,
  };
}

export interface ZoomMeetingAccess {
  /** Fresh host link; Zoom expires it two hours after issue. */
  start_url: string;
  /** Join link as Zoom has it now (its embedded passcode can change). */
  join_url: string | null;
  password: string | null;
  join_before_host: boolean;
}

/** The meeting as Zoom has it now: host link, join link, passcode, settings. */
export async function getZoomMeetingAccess(
  meetingId: number | string,
): Promise<ZoomMeetingAccess> {
  const accessToken = await getZoomAccessToken();
  const response = await fetch(
    `https://api.zoom.us/v2/meetings/${encodeURIComponent(String(meetingId))}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  const raw = await response.text();
  if (!response.ok)
    throw new Error(`Zoom get meeting failed (${response.status}): ${raw}`);
  const meeting = JSON.parse(raw) as {
    start_url?: string;
    join_url?: string;
    password?: string;
    settings?: { join_before_host?: boolean };
  };
  if (!meeting.start_url) throw new Error("Zoom did not return a start URL.");
  return {
    start_url: meeting.start_url,
    join_url: meeting.join_url || null,
    password: meeting.password || null,
    join_before_host: meeting.settings?.join_before_host === true,
  };
}

export async function getZoomStartUrl(
  meetingId: number | string,
): Promise<string> {
  return (await getZoomMeetingAccess(meetingId)).start_url;
}

/**
 * Moves a meeting made before join-before-host was the rule onto it; true
 * when Zoom accepted the change.
 */
export async function openJoinBeforeHost(
  meetingId: number | string,
): Promise<boolean> {
  const accessToken = await getZoomAccessToken();
  const response = await fetch(
    `https://api.zoom.us/v2/meetings/${encodeURIComponent(String(meetingId))}`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ settings: SESSION_SETTINGS }),
    },
  );
  const raw = await response.text();
  if (!response.ok)
    throw new Error(`Zoom update meeting failed (${response.status}): ${raw}`);
  return true;
}

/** WhatsApp line with the account host key (claim host), or "" when unset. */
export function hostKeyLine(): string {
  const key = Deno.env.get("ZOOM_HOST_KEY")?.trim();
  return key
    ? `\nلو احتجت صلاحيات المضيف (كتم الصوت، إخراج حد): Participants ← Claim Host ← اكتب الـ Host Key: ${key}`
    : "";
}

/** "86464099384" -> "864 6409 9384", the way Zoom prints meeting IDs. */
export function formatMeetingId(id: string | number): string {
  const d = String(id).replace(/\D/g, "");
  if (d.length === 11) return `${d.slice(0, 3)} ${d.slice(3, 7)} ${d.slice(7)}`;
  if (d.length === 10) return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
  return d;
}

/**
 * The one meeting message the tutor and the students both get, laid out like
 * Zoom's own invitation (topic, time, link, meeting ID, passcode).
 */
export function meetingInvite(input: {
  title: string;
  /** e.g. "2026-10-28 الساعة 20:00 بتوقيت القاهرة" */
  when: string;
  joinUrl: string;
  meetingId?: string | number | null;
  password?: string | null;
}): string {
  const id = input.meetingId ?? meetingIdFromJoinUrl(input.joinUrl);
  return [
    `الموضوع: ${input.title}`,
    `الموعد: ${input.when}`,
    "",
    "رابط الاجتماع على Zoom:",
    input.joinUrl,
    "",
    ...(id ? [`Meeting ID: ${formatMeetingId(id)}`] : []),
    ...(input.password ? [`Passcode: ${input.password}`] : []),
    "",
    `الدخول بيفتح قبل الموعد بـ ${JOIN_EARLY_MINUTES} دقايق.`,
  ].join("\n");
}

/** WhatsApp line with the meeting passcode, or "" when there is none. */
export const passcodeLine = (password: string | null | undefined) =>
  password ? `\nكود الدخول (Passcode): ${password}` : "";

/** Meeting id from a Zoom join link (…/j/123456789?pwd=…), for older rows. */
export function meetingIdFromJoinUrl(
  url: string | null | undefined,
): string | null {
  const match = /\/j\/(\d{9,12})/.exec(url ?? "");
  return match ? match[1] : null;
}

/** "2026-10-30" + "19:00" in Cairo time (DST-aware) as a UTC ISO string. */
export function cairoToUtcIso(date: string, time: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const asUtc = Date.UTC(y, m - 1, d, hh, mm);
  const offsetAt = (ts: number) => {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Africa/Cairo",
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).formatToParts(new Date(ts));
    const get = (type: string) =>
      Number(parts.find((p) => p.type === type)?.value);
    return (
      Date.UTC(
        get("year"),
        get("month") - 1,
        get("day"),
        get("hour"),
        get("minute"),
      ) - ts
    );
  };
  let ts = asUtc - offsetAt(asUtc);
  ts = asUtc - offsetAt(ts);
  return new Date(ts).toISOString();
}

/** Cairo wall-clock date and time ("2026-10-30", "19:00") of a UTC instant. */
export function cairoWallClock(iso: string): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${get("hour")}:${get("minute")}`,
  };
}
