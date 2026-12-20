import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  HardDrive,
  Loader2,
  RefreshCw,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/contexts/LanguageContext";

interface RecentRecording {
  id: string;
  title: string;
  status: string;
  last_error: string | null;
  drive_url: string | null;
  file_size: number | null;
  uploaded_bytes: number;
  created_at: string;
}

interface DriveStatus {
  configured: boolean;
  connected: boolean;
  email: string | null;
  webhookReady: boolean;
  recent: RecentRecording[];
}

async function call(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke(
    "google-drive-connect",
    { body },
  );
  if (error) {
    let message = error.message;
    const ctx = (error as { context?: Response }).context;
    if (ctx) {
      try {
        const b = (await ctx.json()) as { error?: string };
        if (b?.error) message = b.error;
      } catch {
        // keep the generic message
      }
    }
    throw new Error(message);
  }
  return data;
}

/** Google Drive connection for Zoom recordings, plus the latest uploads. */
const AdminDriveRecordings = () => {
  const { tr } = useLanguage();
  const [status, setStatus] = useState<DriveStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [retrying, setRetrying] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setStatus((await call({ action: "status" })) as DriveStatus);
    } catch (e) {
      toast.error((e as Error).message);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const connect = async () => {
    setConnecting(true);
    try {
      const { url } = (await call({
        action: "start",
        origin: window.location.origin,
      })) as { url: string };
      window.location.assign(url);
    } catch (e) {
      toast.error((e as Error).message);
      setConnecting(false);
    }
  };

  const retry = async (id: string) => {
    setRetrying(id);
    try {
      await call({ action: "retry", id });
      toast.success(
        tr("هيترفع تاني خلال 5 دقايق", "It will retry within 5 minutes"),
      );
      void load();
    } catch (e) {
      toast.error((e as Error).message);
    }
    setRetrying(null);
  };

  const Check = ({
    ok,
    label,
    hint,
  }: {
    ok: boolean;
    label: string;
    hint?: string;
  }) => (
    <div className="flex items-start gap-2 text-sm">
      {ok ? (
        <CheckCircle2 size={16} className="text-success shrink-0 mt-0.5" />
      ) : (
        <XCircle size={16} className="text-destructive shrink-0 mt-0.5" />
      )}
      <div>
        <div className="font-bold">{label}</div>
        {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
      </div>
    </div>
  );

  const statusLabel = (r: RecentRecording) => {
    if (r.status === "done") return tr("اترفع", "Uploaded");
    if (r.status === "failed") return tr("فشل", "Failed");
    if (r.status === "uploading" && r.file_size)
      return `${tr("بيترفع", "Uploading")} ${Math.floor((100 * r.uploaded_bytes) / r.file_size)}%`;
    return tr("في الانتظار", "Queued");
  };

  return (
    <div className="card-base p-6 space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <HardDrive size={18} className="text-primary" />
          <h3 className="font-extrabold text-lg">
            {tr(
              "تسجيلات Zoom على Google Drive",
              "Zoom recordings on Google Drive",
            )}
          </h3>
        </div>
        <button
          onClick={() => void load()}
          className="text-xs text-muted-foreground hover:text-primary flex items-center gap-1"
        >
          <RefreshCw size={12} /> {tr("تحديث", "Refresh")}
        </button>
      </div>

      {loading && !status ? (
        <div className="flex justify-center py-6">
          <Loader2 className="animate-spin text-primary" size={22} />
        </div>
      ) : status ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Check
              ok={status.configured}
              label={tr("مفاتيح Google", "Google keys")}
              hint={
                status.configured
                  ? undefined
                  : "GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET"
              }
            />
            <Check
              ok={status.connected}
              label={tr("Google Drive متربط", "Google Drive connected")}
              hint={status.email ?? undefined}
            />
            <Check
              ok={status.webhookReady}
              label={tr("إشعارات Zoom", "Zoom notifications")}
              hint={
                status.webhookReady ? undefined : "ZOOM_WEBHOOK_SECRET_TOKEN"
              }
            />
          </div>

          <button
            disabled={!status.configured || connecting}
            onClick={() => void connect()}
            className={`${status.connected ? "btn-outline" : "btn-primary"} !py-2.5 text-sm inline-flex items-center gap-2 disabled:opacity-50`}
          >
            {connecting ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <HardDrive size={14} />
            )}
            {status.connected
              ? tr("ربط حساب Google تاني", "Connect a different Google account")
              : tr("ربط Google Drive", "Connect Google Drive")}
          </button>

          <div>
            <h4 className="font-bold text-sm mb-2">
              {tr("آخر التسجيلات", "Latest recordings")}
            </h4>
            {status.recent.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {tr(
                  "لسه مفيش تسجيلات. أول ما حصة متسجّلة تخلص، Zoom هيبعتها هنا.",
                  "No recordings yet. Zoom sends each recorded session here when it ends.",
                )}
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {status.recent.map((r) => (
                  <li
                    key={r.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm"
                  >
                    <div className="min-w-0">
                      <div className="font-bold truncate">{r.title}</div>
                      {r.last_error && r.status !== "done" && (
                        <div
                          className="text-xs text-destructive truncate"
                          dir="ltr"
                        >
                          {r.last_error}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <span
                        className={`text-xs font-bold ${r.status === "done" ? "text-success" : r.status === "failed" ? "text-destructive" : "text-muted-foreground"}`}
                      >
                        {statusLabel(r)}
                      </span>
                      {r.drive_url && (
                        <a
                          href={r.drive_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-bold text-primary inline-flex items-center gap-1"
                        >
                          Drive <ExternalLink size={11} />
                        </a>
                      )}
                      {r.status === "failed" && (
                        <button
                          disabled={retrying === r.id}
                          onClick={() => void retry(r.id)}
                          className="text-xs font-bold text-primary inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <RotateCcw size={11} /> {tr("إعادة", "Retry")}
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
};

export default AdminDriveRecordings;
