// One-use account activation links for approved tutors. The link carries a
// random token; only its SHA-256 is kept (auth app_metadata.tutor_invite), so
// the link works without email/SMTP and survives WhatsApp link previews (the
// password is set by a form POST, never by opening the link).
import { sha256Hex } from "./security.ts";

export const INVITE_DAYS = 7;

export type TutorInvite = { hash: string; expires_at: string };

export async function newTutorInvite(): Promise<{
  token: string;
  invite: TutorInvite;
}> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return {
    token,
    invite: {
      hash: await sha256Hex(token),
      expires_at: new Date(
        Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000,
      ).toISOString(),
    },
  };
}

/** The token rides in the fragment so it never reaches server or proxy logs. */
export function tutorInviteUrl(
  siteUrl: string,
  userId: string,
  token: string,
): string {
  return `${siteUrl.replace(/\/$/, "")}/welcome#u=${userId}&t=${token}`;
}
