import { useCallback, useEffect, useState } from "react";
import { CalendarPlus, Loader2, RefreshCw, Wallet } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { bookSessionWithCredit } from "@/lib/sessionCredits";
import { useLanguage } from "@/contexts/LanguageContext";

interface TeacherOption {
  user_id: string;
  full_name: string | null;
}

interface CreditRow {
  id: string;
  student_id: string;
  total: number;
  used: number;
  created_at: string;
  student_name?: string;
}

/**
 * Paid session balances (packages and admin links). Each booking made here
 * creates a normal session request, so assignment, Zoom, invoices and tutor
 * earnings work exactly as for site bookings.
 */
export default function AdminSessionCredits({
  refreshKey,
  teachers,
  onBooked,
}: {
  refreshKey: number;
  teachers: TeacherOption[];
  onBooked: () => void;
}) {
  const { tr } = useLanguage();
  const [rows, setRows] = useState<CreditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showUsed, setShowUsed] = useState(false);
  const [bookingId, setBookingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    teacherId: "",
    subject: "",
    date: "",
    time: "",
    notes: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("session_credits")
      .select("id, student_id, total, used, created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error)
      toast.error(
        tr("تعذر تحميل أرصدة الحصص:", "Couldn't load session credits: ") +
          error.message,
      );
    const credits = (data as CreditRow[]) || [];
    const ids = [...new Set(credits.map((c) => c.student_id))];
    if (ids.length) {
      const { data: profiles } = await supabase.rpc("get_public_profiles", {
        _user_ids: ids,
      });
      const names = new Map(
        (profiles || []).map((p) => [p.user_id, p.full_name]),
      );
      credits.forEach((c) => (c.student_name = names.get(c.student_id) || "—"));
    }
    setRows(credits);
    setLoading(false);
  }, [tr]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const book = async (credit: CreditRow) => {
    if (!form.date || !form.time)
      return toast.error(
        tr("حدد تاريخ ووقت الحصة", "Pick the session date and time"),
      );
    setSaving(true);
    try {
      await bookSessionWithCredit({
        creditId: credit.id,
        teacherId: form.teacherId || null,
        subject: form.subject.trim() || null,
        date: form.date,
        time: form.time,
        notes: form.notes.trim() || null,
      });
      toast.success(
        tr(
          "اتحجزت الحصة من الرصيد. عيّن المدرس وأكدها من الجدول.",
          "Session booked from credit. Assign the tutor and confirm it from the table.",
        ),
      );
      setBookingId(null);
      setForm({ teacherId: "", subject: "", date: "", time: "", notes: "" });
      void load();
      onBooked();
    } catch (e) {
      toast.error((e as Error).message);
    }
    setSaving(false);
  };

  const visible = showUsed ? rows : rows.filter((r) => r.used < r.total);

  return (
    <div className="card-base p-6 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Wallet size={18} className="text-primary" />
          <h3 className="font-extrabold text-lg">
            {tr("أرصدة الحصص", "Session credits")}
          </h3>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <label className="flex items-center gap-1 text-muted-foreground">
            <input
              type="checkbox"
              checked={showUsed}
              onChange={(e) => setShowUsed(e.target.checked)}
            />
            {tr("عرض الأرصدة المستهلكة", "Show used-up credits")}
          </label>
          <button
            onClick={() => void load()}
            className="text-muted-foreground hover:text-primary flex items-center gap-1"
          >
            <RefreshCw size={12} /> {tr("تحديث", "Refresh")}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-4">
          <Loader2 className="animate-spin text-primary" size={20} />
        </div>
      ) : visible.length === 0 ? (
        <p className="text-muted-foreground text-sm text-center py-4">
          {tr("لا توجد أرصدة حصص متاحة", "No session credits available")}
        </p>
      ) : (
        <div className="space-y-2">
          {visible.map((c) => {
            const left = c.total - c.used;
            return (
              <div key={c.id} className="rounded-xl border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-sm">{c.student_name}</div>
                    <div className="text-xs text-muted-foreground">
                      {tr("اتحجز", "Booked")} {c.used} {tr("من", "of")}{" "}
                      {c.total} {tr("— متبقي", "— remaining")}{" "}
                      <strong className="text-foreground">{left}</strong>
                    </div>
                  </div>
                  {left > 0 && (
                    <button
                      onClick={() =>
                        setBookingId(bookingId === c.id ? null : c.id)
                      }
                      className="btn-outline !py-1.5 text-xs flex items-center gap-1"
                    >
                      <CalendarPlus size={13} />{" "}
                      {tr("احجز حصة", "Book a session")}
                    </button>
                  )}
                </div>
                {bookingId === c.id && (
                  <div className="grid gap-2 md:grid-cols-5 mt-3">
                    <select
                      value={form.teacherId}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, teacherId: e.target.value }))
                      }
                      className="input-base !py-2 text-sm"
                    >
                      <option value="">
                        {tr("المدرس (يتحدد بعدين)", "Tutor (assign later)")}
                      </option>
                      {teachers.map((t) => (
                        <option key={t.user_id} value={t.user_id}>
                          {t.full_name || "—"}
                        </option>
                      ))}
                    </select>
                    <input
                      value={form.subject}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, subject: e.target.value }))
                      }
                      placeholder={tr("المادة", "Subject")}
                      className="input-base !py-2 text-sm"
                      maxLength={200}
                    />
                    <input
                      type="date"
                      value={form.date}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, date: e.target.value }))
                      }
                      className="input-base !py-2 text-sm"
                      dir="ltr"
                    />
                    <input
                      type="time"
                      value={form.time}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, time: e.target.value }))
                      }
                      className="input-base !py-2 text-sm"
                      dir="ltr"
                    />
                    <button
                      disabled={saving}
                      onClick={() => void book(c)}
                      className="btn-primary !py-2 text-sm flex items-center justify-center gap-1 disabled:opacity-50"
                    >
                      {saving && <Loader2 size={13} className="animate-spin" />}
                      {tr("حجز", "Book")}
                    </button>
                    <input
                      value={form.notes}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, notes: e.target.value }))
                      }
                      placeholder={tr("ملاحظات", "Notes")}
                      className="input-base !py-2 text-sm md:col-span-5"
                      maxLength={1000}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
