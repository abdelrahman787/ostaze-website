import { useCallback, useEffect, useState } from "react";
import { Copy, Link2, Loader2, RefreshCw, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage, type Tr } from "@/contexts/LanguageContext";
import { getCheckoutAmountEGP, SAR_TO_EGP } from "@/lib/pricing";
import StudentPicker, {
  type StudentContact,
} from "@/components/admin/StudentPicker";
import {
  createAdminPaymentLink,
  type PaymentLinkKind,
} from "@/lib/adminPaymentLinks";

interface IgcseOption {
  id: string;
  title: string;
  title_ar: string | null;
  price_egp: number;
}

interface TeacherOption {
  user_id: string;
  full_name: string | null;
}

interface CourseOption {
  id: string;
  title: string;
  price: number;
}

interface LinkRow {
  id: string;
  purpose: string;
  customer_name: string | null;
  customer_phone: string | null;
  amount: number;
  status: string;
  payment_url: string | null;
  expires_at: string | null;
  created_at: string;
  igcse_course_id: string | null;
  course_id: string | null;
  quantity: number;
  item_description: string | null;
}

const EXPIRY_OPTIONS = [24, 48, 72, 168];

const KIND_LABELS: Record<PaymentLinkKind, { ar: string; en: string }> = {
  session: { ar: "حصص خاصة", en: "Private sessions" },
  igcse_course: { ar: "كورس IGCSE", en: "IGCSE course" },
  course: { ar: "كورس مسجّل", en: "Recorded course" },
  custom: {
    ar: "أي حاجة تانية (مبلغ مخصص)",
    en: "Anything else (custom amount)",
  },
};

const round2 = (n: number) => Math.round(n * 100) / 100;

function linkState(row: LinkRow, tr: Tr): { label: string; className: string } {
  if (row.status === "paid")
    return {
      label: tr("تم الدفع", "Paid"),
      className: "bg-success/10 text-success",
    };
  if (row.status === "failed")
    return {
      label: tr("فشل الدفع", "Payment failed"),
      className: "bg-destructive/10 text-destructive",
    };
  if (row.expires_at && new Date(row.expires_at).getTime() < Date.now())
    return {
      label: tr("انتهت الصلاحية", "Expired"),
      className: "bg-muted text-muted-foreground",
    };
  return {
    label: tr("بانتظار الدفع", "Awaiting payment"),
    className: "bg-warning/10 text-warning",
  };
}

async function copy(url: string, tr: Tr) {
  try {
    await navigator.clipboard.writeText(url);
    toast.success(tr("تم نسخ رابط الدفع", "Payment link copied"));
  } catch {
    toast.error(
      tr(
        "تعذر النسخ. انسخ الرابط يدويًا.",
        "Couldn't copy. Copy the link by hand.",
      ),
    );
  }
}

/**
 * Payment links for WhatsApp customers: the admin picks what is being paid for,
 * the server sets the price, and the link status follows the Kashier webhook.
 */
export default function AdminPaymentLinks({
  refreshKey,
  teachers,
}: {
  refreshKey: number;
  teachers: TeacherOption[];
}) {
  const { tr, d } = useLanguage();
  const [courses, setCourses] = useState<IgcseOption[]>([]);
  const [recorded, setRecorded] = useState<CourseOption[]>([]);
  const [rows, setRows] = useState<LinkRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [kind, setKind] = useState<PaymentLinkKind>("session");
  const [courseId, setCourseId] = useState("");
  const [recordedId, setRecordedId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [itemDescription, setItemDescription] = useState("");
  const [customAmount, setCustomAmount] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [subject, setSubject] = useState("");
  const [sessionDate, setSessionDate] = useState("");
  const [sessionTime, setSessionTime] = useState("");
  const [student, setStudent] = useState<StudentContact | null>(null);
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [expiresHours, setExpiresHours] = useState(48);
  const [lastUrl, setLastUrl] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("payments")
      .select(
        "id, purpose, customer_name, customer_phone, amount, status, payment_url, expires_at, created_at, igcse_course_id, course_id, quantity, item_description",
      )
      .not("created_by", "is", null)
      .order("created_at", { ascending: false })
      .limit(30);
    if (error)
      toast.error(
        tr("تعذر تحميل روابط الدفع:", "Couldn't load payment links: ") +
          error.message,
      );
    setRows((data as LinkRow[]) || []);
    setLoading(false);
  }, [tr]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  useEffect(() => {
    supabase
      .from("igcse_courses")
      .select("id, title, title_ar, price_egp")
      .eq("is_published", true)
      .gt("price_egp", 0)
      .order("sort_order")
      .then(({ data }) => setCourses((data as IgcseOption[]) || []));
    supabase
      .from("courses")
      .select("id, title, price")
      .eq("is_published", true)
      .gt("price", 0)
      .order("title")
      .then(({ data }) => setRecorded((data as CourseOption[]) || []));
  }, []);

  const selectedCourse = courses.find((c) => c.id === courseId);
  const selectedRecorded = recorded.find((c) => c.id === recordedId);
  // Preview only; the server sets the charged amount.
  const amount =
    kind === "session"
      ? round2(getCheckoutAmountEGP() * quantity)
      : kind === "igcse_course"
        ? selectedCourse?.price_egp
        : kind === "course"
          ? selectedRecorded && round2(selectedRecorded.price * SAR_TO_EGP)
          : Number(customAmount) > 0
            ? round2(Number(customAmount))
            : undefined;

  const submit = async (sendWhatsapp: boolean) => {
    if (!student)
      return toast.error(
        tr("اختار الطالب من القائمة", "Pick the student from the list"),
      );
    const digits = phone.replace(/[^0-9]/g, "");
    if (sendWhatsapp && digits.length < 8)
      return toast.error(
        tr(
          "اكتب رقم واتساب صحيح بالكود الدولي (مثال: 2010...)",
          "Enter a valid WhatsApp number with country code (e.g. 2010...)",
        ),
      );
    if (kind === "igcse_course" && !courseId)
      return toast.error(tr("اختار كورس IGCSE", "Pick an IGCSE course"));
    if (kind === "course" && !recordedId)
      return toast.error(
        tr("اختار الكورس المسجّل", "Pick the recorded course"),
      );
    if (kind === "custom" && itemDescription.trim().length < 2)
      return toast.error(
        tr(
          "اكتب العميل بيدفع مقابل إيه",
          "Describe what the customer is paying for",
        ),
      );
    if (kind === "custom" && !(Number(customAmount) >= 1))
      return toast.error(
        tr("اكتب المبلغ بالجنيه المصري", "Enter the amount in EGP"),
      );
    if (kind === "session" && !sessionDate !== !sessionTime)
      return toast.error(
        tr(
          "حدد تاريخ ووقت الحصة الأولى مع بعض، أو سيبهم فاضيين",
          "Set both the first session's date and time, or leave both empty",
        ),
      );
    setCreating(true);
    try {
      const result = await createAdminPaymentLink({
        kind,
        quantity: kind === "session" ? quantity : undefined,
        igcseCourseId: kind === "igcse_course" ? courseId : undefined,
        courseId: kind === "course" ? recordedId : undefined,
        itemDescription: kind === "custom" ? itemDescription.trim() : undefined,
        customAmount: kind === "custom" ? Number(customAmount) : undefined,
        teacherId:
          kind === "session" && sessionDate && teacherId
            ? teacherId
            : undefined,
        subject:
          kind === "session" && sessionDate && subject.trim()
            ? subject.trim()
            : undefined,
        preferredDate:
          kind === "session" && sessionDate ? sessionDate : undefined,
        preferredTime:
          kind === "session" && sessionDate ? sessionTime : undefined,
        studentId: student.user_id,
        customerPhone: digits.length >= 8 ? digits : undefined,
        note: note.trim() || undefined,
        expiresHours,
        sendWhatsapp,
      });
      setLastUrl(result.url);
      if (sendWhatsapp && result.whatsappError)
        toast.error(
          tr(
            `اتعمل الرابط، بس الواتساب ما اتبعتش: ${result.whatsappError}. انسخ الرابط وابعته يدويًا.`,
            `Link created, but WhatsApp wasn't sent: ${result.whatsappError}. Copy the link and send it by hand.`,
          ),
          { duration: 12000 },
        );
      else
        toast.success(
          sendWhatsapp
            ? tr(
                "اتعمل الرابط واتبعت للعميل واتساب",
                "Link created and sent to the customer on WhatsApp",
              )
            : tr("اتعمل رابط الدفع", "Payment link created"),
        );
      setStudent(null);
      setPhone("");
      setNote("");
      setItemDescription("");
      setCustomAmount("");
      setQuantity(1);
      setTeacherId("");
      setSubject("");
      setSessionDate("");
      setSessionTime("");
      void load();
    } catch (e) {
      toast.error((e as Error).message);
    }
    setCreating(false);
  };

  return (
    <div className="card-base p-6 space-y-5">
      <div className="flex items-center gap-2">
        <Link2 size={18} className="text-primary" />
        <h3 className="font-extrabold text-lg">
          {tr("رابط دفع لأي حاجة", "Payment link for anything")}
        </h3>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <StudentPicker
          value={student}
          onChange={(s) => {
            setStudent(s);
            setPhone(s?.phone?.replace(/[^0-9]/g, "") ?? "");
          }}
        />
        {student && (
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder={tr(
              "رقم الواتساب للرابط ده بالكود الدولي (مثال: 201012345678)",
              "WhatsApp number for this link, with country code (e.g. 201012345678)",
            )}
            className="input-base !py-2.5 text-sm md:col-span-2"
            dir="ltr"
            inputMode="tel"
          />
        )}
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as typeof kind)}
          className="input-base !py-2.5 text-sm"
        >
          {(Object.keys(KIND_LABELS) as PaymentLinkKind[]).map((k) => (
            <option key={k} value={k}>
              {d(KIND_LABELS[k])}
            </option>
          ))}
        </select>
        {kind === "session" && (
          <label className="flex items-center gap-2 text-sm">
            <span className="whitespace-nowrap text-muted-foreground">
              {tr("عدد الحصص", "Sessions")}
            </span>
            <input
              type="number"
              min={1}
              max={50}
              value={quantity}
              onChange={(e) =>
                setQuantity(
                  Math.min(
                    50,
                    Math.max(1, Math.floor(Number(e.target.value)) || 1),
                  ),
                )
              }
              className="input-base !py-2.5 text-sm"
              dir="ltr"
            />
          </label>
        )}
        {kind === "session" && (
          <>
            <div className="md:col-span-2 rounded-xl border border-border p-3 space-y-2">
              <p className="text-xs text-muted-foreground">
                {tr(
                  "الحصة الأولى (اختياري): لو حددتها، الحجز بيتعمل مع الرابط ويتأكد لوحده أول ما العميل يدفع. باقي الحصص بتفضل رصيد تحجزه من «أرصدة الحصص».",
                  "First session (optional): if set, the booking is created with the link and confirmed automatically once the customer pays. The remaining sessions stay as credit you book from «Session credits».",
                )}
              </p>
              <div className="grid gap-2 md:grid-cols-4">
                <select
                  value={teacherId}
                  onChange={(e) => setTeacherId(e.target.value)}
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
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder={tr("المادة", "Subject")}
                  className="input-base !py-2 text-sm"
                  maxLength={200}
                />
                <input
                  type="date"
                  value={sessionDate}
                  onChange={(e) => setSessionDate(e.target.value)}
                  className="input-base !py-2 text-sm"
                  dir="ltr"
                />
                <input
                  type="time"
                  value={sessionTime}
                  onChange={(e) => setSessionTime(e.target.value)}
                  className="input-base !py-2 text-sm"
                  dir="ltr"
                />
              </div>
            </div>
          </>
        )}
        {kind === "course" && (
          <select
            value={recordedId}
            onChange={(e) => setRecordedId(e.target.value)}
            className="input-base !py-2.5 text-sm"
          >
            <option value="">{tr("اختار الكورس", "Pick the course")}</option>
            {recorded.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title} — {round2(c.price * SAR_TO_EGP)} {tr("ج.م", "EGP")}
              </option>
            ))}
          </select>
        )}
        {kind === "custom" && (
          <>
            <input
              value={itemDescription}
              onChange={(e) => setItemDescription(e.target.value)}
              placeholder={tr(
                "العميل بيدفع مقابل إيه (مثال: مراجعة نهائية فيزياء)",
                "What the customer is paying for (e.g. physics final review)",
              )}
              className="input-base !py-2.5 text-sm"
              maxLength={200}
            />
            <input
              type="number"
              min={1}
              step="0.01"
              value={customAmount}
              onChange={(e) => setCustomAmount(e.target.value)}
              placeholder={tr("المبلغ بالجنيه المصري", "Amount in EGP")}
              className="input-base !py-2.5 text-sm"
              dir="ltr"
            />
          </>
        )}
        {kind === "igcse_course" && (
          <select
            value={courseId}
            onChange={(e) => setCourseId(e.target.value)}
            className="input-base !py-2.5 text-sm"
          >
            <option value="">{tr("اختار الكورس", "Pick the course")}</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title_ar || c.title} — {c.price_egp} {tr("ج.م", "EGP")}
              </option>
            ))}
          </select>
        )}
        <select
          value={expiresHours}
          onChange={(e) => setExpiresHours(Number(e.target.value))}
          className="input-base !py-2.5 text-sm"
        >
          {EXPIRY_OPTIONS.map((h) => (
            <option key={h} value={h}>
              {tr("صالح لمدة", "Valid for")} {h} {tr("ساعة", "hours")}
            </option>
          ))}
        </select>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={tr(
            "ملاحظات (المادة، الموعد المطلوب...)",
            "Notes (subject, preferred time...)",
          )}
          className="input-base !py-2.5 text-sm md:col-span-2"
          maxLength={500}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {tr("المبلغ:", "Amount:")}{" "}
          <strong className="text-foreground">
            {amount ? `${amount} ${tr("ج.م", "EGP")}` : "—"}
          </strong>
        </p>
        <div className="flex gap-2">
          <button
            disabled={creating}
            onClick={() => void submit(false)}
            className="btn-outline !py-2.5 text-sm flex items-center gap-2 disabled:opacity-50"
          >
            {creating ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Link2 size={14} />
            )}
            {tr("إنشاء الرابط", "Create link")}
          </button>
          <button
            disabled={creating}
            onClick={() => void submit(true)}
            className="btn-primary !py-2.5 text-sm flex items-center gap-2 disabled:opacity-50"
          >
            <Send size={14} />{" "}
            {tr("إنشاء وإرسال واتساب", "Create & send on WhatsApp")}
          </button>
        </div>
      </div>

      {lastUrl && (
        <div className="flex items-center gap-2 rounded-xl bg-secondary/60 p-3 text-xs">
          <span className="truncate flex-1" dir="ltr">
            {lastUrl}
          </span>
          <button
            onClick={() => void copy(lastUrl, tr)}
            className="font-bold text-primary flex items-center gap-1"
          >
            <Copy size={12} /> {tr("نسخ", "Copy")}
          </button>
        </div>
      )}

      <div>
        <div className="flex items-center justify-between mb-2">
          <h4 className="font-bold text-sm">
            {tr("آخر روابط الدفع", "Recent payment links")}
          </h4>
          <button
            onClick={() => void load()}
            className="text-xs text-muted-foreground hover:text-primary flex items-center gap-1"
          >
            <RefreshCw size={12} /> {tr("تحديث", "Refresh")}
          </button>
        </div>
        {loading ? (
          <div className="flex justify-center py-4">
            <Loader2 className="animate-spin text-primary" size={20} />
          </div>
        ) : rows.length === 0 ? (
          <p className="text-muted-foreground text-sm text-center py-4">
            {tr("لا توجد روابط بعد", "No links yet")}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-muted-foreground text-xs">
                  <th className="text-start py-2 px-2">
                    {tr("العميل", "Customer")}
                  </th>
                  <th className="text-start py-2 px-2">{tr("مقابل", "For")}</th>
                  <th className="text-start py-2 px-2">
                    {tr("المبلغ", "Amount")}
                  </th>
                  <th className="text-start py-2 px-2">
                    {tr("الحالة", "Status")}
                  </th>
                  <th className="text-start py-2 px-2">
                    {tr("الرابط", "Link")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const st = linkState(r, tr);
                  return (
                    <tr key={r.id} className="border-b last:border-0">
                      <td className="py-2 px-2">
                        <div className="font-medium">
                          {r.customer_name || "—"}
                        </div>
                        <div
                          className="text-[11px] text-muted-foreground"
                          dir="ltr"
                        >
                          {r.customer_phone}
                        </div>
                      </td>
                      <td className="py-2 px-2">
                        {r.purpose === "igcse_course"
                          ? `IGCSE: ${r.igcse_course_id}`
                          : r.purpose === "course"
                            ? `${tr("كورس", "Course")}: ${recorded.find((c) => c.id === r.course_id)?.title ?? tr("مسجّل", "recorded")}`
                            : r.purpose === "custom"
                              ? r.item_description
                              : r.quantity > 1
                                ? `${r.quantity} ${tr("حصص خاصة", "private sessions")}`
                                : tr("حصة خاصة", "Private session")}
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap">
                        {r.amount} {tr("ج.م", "EGP")}
                      </td>
                      <td className="py-2 px-2">
                        <span
                          className={`px-2 py-1 rounded-full text-xs font-bold whitespace-nowrap ${st.className}`}
                        >
                          {st.label}
                        </span>
                      </td>
                      <td className="py-2 px-2">
                        {r.payment_url && r.status !== "paid" && (
                          <button
                            onClick={() => void copy(r.payment_url!, tr)}
                            className="text-xs font-bold text-primary hover:underline flex items-center gap-1"
                          >
                            <Copy size={12} /> {tr("نسخ", "Copy")}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
