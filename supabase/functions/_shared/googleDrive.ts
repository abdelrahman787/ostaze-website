// Google Drive for lecture recordings: the admin's own Gmail Drive, connected
// once through OAuth (drive.file scope: the app sees only files it created).
// The refresh token and folder id live in public.internal_secrets (service only).
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const SECRET_REFRESH = "google_drive_refresh_token";
export const SECRET_ACCOUNT = "google_drive_account";
export const SECRET_ROOT = "google_drive_root_folder";
export const ROOT_FOLDER_NAME = "Ostaze - تسجيلات المحاضرات";

const FOLDER_MIME = "application/vnd.google-apps.folder";

// deno-lint-ignore no-explicit-any
type Admin = SupabaseClient<any, any, any>;

export function googleClient() {
  const id = Deno.env.get("GOOGLE_CLIENT_ID");
  const secret = Deno.env.get("GOOGLE_CLIENT_SECRET");
  if (!id || !secret)
    throw new Error("Missing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET.");
  return { id, secret };
}

export async function getSecret(admin: Admin, name: string) {
  const { data } = await admin
    .from("internal_secrets")
    .select("value")
    .eq("name", name)
    .maybeSingle();
  return (data?.value as string | undefined) ?? null;
}

export async function setSecret(admin: Admin, name: string, value: string) {
  const { error } = await admin
    .from("internal_secrets")
    .upsert({ name, value }, { onConflict: "name" });
  if (error) throw error;
}

async function tokenRequest(body: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  });
  const json = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !json.access_token)
    throw new Error(
      `Google token request failed: ${json.error ?? res.status} ${json.error_description ?? ""}`,
    );
  return json;
}

/** Exchanges the OAuth code from the consent redirect. */
export function exchangeCode(code: string, redirectUri: string) {
  const { id, secret } = googleClient();
  return tokenRequest({
    grant_type: "authorization_code",
    code,
    client_id: id,
    client_secret: secret,
    redirect_uri: redirectUri,
  });
}

/** A fresh access token from the stored refresh token. */
export async function driveAccessToken(admin: Admin): Promise<string> {
  const refresh = await getSecret(admin, SECRET_REFRESH);
  if (!refresh) throw new Error("Google Drive is not connected.");
  const { id, secret } = googleClient();
  const json = await tokenRequest({
    grant_type: "refresh_token",
    refresh_token: refresh,
    client_id: id,
    client_secret: secret,
  });
  return json.access_token!;
}

async function drive(
  token: string,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  return await fetch(`https://www.googleapis.com${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
  });
}

async function driveJson<T>(token: string, path: string, init?: RequestInit) {
  const res = await drive(token, path, init);
  const raw = await res.text();
  if (!res.ok)
    throw new Error(`Google Drive ${path.split("?")[0]} failed (${res.status}): ${raw.slice(0, 300)}`);
  return JSON.parse(raw) as T;
}

export async function accountEmail(token: string) {
  const about = await driveJson<{ user?: { emailAddress?: string } }>(
    token,
    "/drive/v3/about?fields=user(emailAddress)",
  );
  return about.user?.emailAddress ?? "";
}

/** Finds or creates a folder (only folders this app created are visible to it). */
export async function ensureFolder(
  token: string,
  name: string,
  parentId?: string | null,
): Promise<string> {
  const q = [
    `mimeType='${FOLDER_MIME}'`,
    `name='${name.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`,
    "trashed=false",
    parentId ? `'${parentId}' in parents` : "'root' in parents",
  ].join(" and ");
  const found = await driveJson<{ files: { id: string }[] }>(
    token,
    `/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id)&pageSize=1`,
  );
  if (found.files?.[0]?.id) return found.files[0].id;
  const created = await driveJson<{ id: string }>(token, "/drive/v3/files", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      mimeType: FOLDER_MIME,
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });
  return created.id;
}

/** The app's root folder, recreated if the stored one was deleted. */
export async function rootFolder(admin: Admin, token: string) {
  const stored = await getSecret(admin, SECRET_ROOT);
  if (stored) {
    const res = await drive(
      token,
      `/drive/v3/files/${encodeURIComponent(stored)}?fields=id,trashed`,
    );
    if (res.ok) {
      const f = (await res.json()) as { trashed?: boolean };
      if (!f.trashed) return stored;
    } else await res.body?.cancel();
  }
  const id = await ensureFolder(token, ROOT_FOLDER_NAME, null);
  await setSecret(admin, SECRET_ROOT, id);
  return id;
}

/** Starts a resumable upload and returns its session URL (valid ~1 week). */
export async function startResumableUpload(
  token: string,
  input: { name: string; parentId: string; size: number; mimeType: string },
): Promise<string> {
  const res = await drive(token, "/upload/drive/v3/files?uploadType=resumable", {
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": input.mimeType,
      "X-Upload-Content-Length": String(input.size),
    },
    body: JSON.stringify({ name: input.name, parents: [input.parentId] }),
  });
  const location = res.headers.get("location");
  const raw = await res.text();
  if (!res.ok || !location)
    throw new Error(`Drive upload start failed (${res.status}): ${raw.slice(0, 300)}`);
  return location;
}

/** Bytes Drive has already received for an upload session (0 if none). */
export async function uploadedOffset(
  sessionUrl: string,
  total: number,
): Promise<{ offset: number; fileId?: string }> {
  const res = await fetch(sessionUrl, {
    method: "PUT",
    headers: { "Content-Range": `bytes */${total}`, "Content-Length": "0" },
  });
  if (res.status === 200 || res.status === 201) {
    const f = (await res.json()) as { id: string };
    return { offset: total, fileId: f.id };
  }
  await res.body?.cancel();
  if (res.status === 308) {
    const range = res.headers.get("range"); // "bytes=0-12345"
    const end = range ? Number(range.split("-")[1]) : -1;
    return { offset: end + 1 };
  }
  throw new Error(`Drive upload session expired (${res.status}).`);
}

/** Sends one chunk; returns the new offset, or the file id when it was the last. */
export async function uploadChunk(
  sessionUrl: string,
  chunk: Uint8Array,
  start: number,
  total: number,
): Promise<{ offset: number; fileId?: string }> {
  const end = start + chunk.byteLength - 1;
  const res = await fetch(sessionUrl, {
    method: "PUT",
    headers: {
      "Content-Length": String(chunk.byteLength),
      "Content-Range": `bytes ${start}-${end}/${total}`,
    },
    body: chunk,
  });
  if (res.status === 200 || res.status === 201) {
    const f = (await res.json()) as { id: string };
    return { offset: total, fileId: f.id };
  }
  if (res.status === 308) {
    await res.body?.cancel();
    const range = res.headers.get("range");
    return { offset: range ? Number(range.split("-")[1]) + 1 : start };
  }
  const raw = await res.text();
  throw new Error(`Drive chunk upload failed (${res.status}): ${raw.slice(0, 300)}`);
}

/** Anyone with the link can view (students and tutors may not use Google). */
export async function shareByLink(token: string, fileId: string) {
  await driveJson(token, `/drive/v3/files/${encodeURIComponent(fileId)}/permissions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role: "reader", type: "anyone" }),
  });
  return `https://drive.google.com/file/d/${fileId}/view`;
}
