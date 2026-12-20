import { useEffect, useState } from "react";
import { ExternalLink, Loader2, PlayCircle, Video } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/contexts/LanguageContext";

interface RecordingItem {
  id: string;
  title: string;
  recorded_at: string | null;
  status: string;
  drive_url: string | null;
  created_at: string;
}

/**
 * Zoom recordings of the viewer's sessions, copied to Google Drive (database
 * RLS limits rows to the session's student and tutor). Hidden until one exists.
 */
const MyRecordings = () => {
  const { tr, lang } = useLanguage();
  const [items, setItems] = useState<RecordingItem[] | null>(null);

  useEffect(() => {
    let alive = true;
    void supabase
      .from("lecture_recordings")
      .select("id, title, recorded_at, status, drive_url, created_at")
      .not("session_request_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(50)
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) console.error("recordings load failed:", error.message);
        setItems((data as RecordingItem[]) || []);
      });
    return () => {
      alive = false;
    };
  }, []);

  if (items === null)
    return (
      <div className="flex justify-center py-4">
        <Loader2 className="animate-spin text-primary" size={20} />
      </div>
    );
  if (items.length === 0) return null;

  const when = (r: RecordingItem) =>
    new Date(r.recorded_at ?? r.created_at).toLocaleString(
      lang === "ar" ? "ar-EG" : "en-GB",
      { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Cairo" },
    );

  return (
    <section className="card-base p-5 space-y-3">
      <div className="flex items-center gap-2">
        <Video size={18} className="text-primary" />
        <h3 className="font-extrabold">
          {tr("تسجيلات حصصي", "My session recordings")}
        </h3>
      </div>
      <ul className="divide-y divide-border">
        {items.map((r) => (
          <li
            key={r.id}
            className="py-3 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <div className="font-bold text-sm truncate">{r.title}</div>
              <div className="text-xs text-muted-foreground">{when(r)}</div>
            </div>
            {r.status === "done" && r.drive_url ? (
              <a
                href={r.drive_url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary !py-2 !px-4 text-xs inline-flex items-center gap-1.5"
              >
                <PlayCircle size={14} />{" "}
                {tr("مشاهدة التسجيل", "Watch recording")}
                <ExternalLink size={12} className="opacity-70" />
              </a>
            ) : r.status === "failed" ? (
              <span className="text-xs font-bold text-destructive">
                {tr(
                  "اتأخر رفع التسجيل، والإدارة بتتابعه",
                  "Upload delayed; the team is on it",
                )}
              </span>
            ) : (
              <span className="text-xs font-bold text-muted-foreground inline-flex items-center gap-1.5">
                <Loader2 size={12} className="animate-spin" />
                {tr("التسجيل بيترفع…", "Uploading recording…")}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
};

export default MyRecordings;
