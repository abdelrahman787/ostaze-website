import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Download,
  Loader2,
  MessageCircle,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/contexts/LanguageContext";

interface LeadRow {
  id: string;
  lecture_title: string | null;
  share_label: string | null;
  full_name: string;
  phone: string;
  email: string;
  result: string;
  created_at: string;
}

const PAGE_LIMIT = 5000;

/** Egyptian local numbers (01xxxxxxxxx) -> 201xxxxxxxxx for wa.me. */
const waNumber = (phone: string) =>
  /^01\d{9}$/.test(phone) ? `2${phone}` : phone.replace(/^00/, "");

const csvCell = (v: string) => {
  // Neutralize spreadsheet formulas and quote every cell.
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return `"${safe.replace(/"/g, '""')}"`;
};

// Everyone who filled the form on a shared lecture link (lecture-access).
export default function AdminLeads() {
  const { tr, lang } = useLanguage();
  const [rows, setRows] = useState<LeadRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [lecture, setLecture] = useState("all");
  const [result, setResult] = useState("all");

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("lecture_leads")
      .select(
        "id, lecture_title, share_label, full_name, phone, email, result, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(PAGE_LIMIT);
    setLoading(false);
    if (error) toast.error(error.message);
    else setRows(data ?? []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const lectures = useMemo(
    () => Array.from(new Set(rows.map((r) => r.lecture_title ?? "—"))).sort(),
    [rows],
  );

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (lecture === "all" || (r.lecture_title ?? "—") === lecture) &&
        (result === "all" || r.result === result) &&
        (!needle ||
          r.full_name.toLowerCase().includes(needle) ||
          r.phone.includes(needle) ||
          r.email.includes(needle)),
    );
  }, [rows, q, lecture, result]);

  const stats = useMemo(() => {
    const ok = rows.filter((r) => r.result === "ok");
    const weekAgo = Date.now() - 7 * 864e5;
    return {
      total: rows.length,
      unique: new Set(ok.map((r) => r.phone)).size,
      week: ok.filter((r) => Date.parse(r.created_at) >= weekAgo).length,
      failed: rows.length - ok.length,
    };
  }, [rows]);

  const fmt = (iso: string) =>
    new Date(iso).toLocaleString(lang === "ar" ? "ar-EG" : "en-GB", {
      timeZone: "Africa/Cairo",
      dateStyle: "medium",
      timeStyle: "short",
    });

  const resultLabel = (r: string) =>
    r === "ok"
      ? tr("دخل", "Opened")
      : r === "wrong_code"
        ? tr("كود غلط", "Wrong code")
        : tr("جهاز تاني", "Other device");

  const exportCsv = () => {
    const header = [
      "date",
      "name",
      "phone",
      "email",
      "lecture",
      "link",
      "result",
    ];
    const lines = shown.map((r) =>
      [
        new Date(r.created_at).toISOString(),
        r.full_name,
        r.phone,
        r.email,
        r.lecture_title ?? "",
        r.share_label ?? "",
        r.result,
      ]
        .map(csvCell)
        .join(","),
    );
    const blob = new Blob(["﻿" + [header.join(","), ...lines].join("\n")], {
      type: "text/csv;charset=utf-8",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `ostaze-leads-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const remove = async (r: LeadRow) => {
    if (!window.confirm(tr(`مسح ${r.full_name}؟`, `Delete ${r.full_name}?`)))
      return;
    const { error } = await supabase
      .from("lecture_leads")
      .delete()
      .eq("id", r.id);
    if (error) toast.error(error.message);
    else setRows((list) => list.filter((x) => x.id !== r.id));
  };

  const kpis = [
    { label: tr("كل المحاولات", "All submissions"), value: stats.total },
    { label: tr("أشخاص دخلوا", "People who opened"), value: stats.unique },
    { label: tr("دخول آخر 7 أيام", "Opens, last 7 days"), value: stats.week },
    { label: tr("محاولات فاشلة", "Failed attempts"), value: stats.failed },
  ];

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map((k) => (
          <div key={k.label} className="card-base p-4">
            <div className="text-2xl font-black">{k.value}</div>
            <div className="text-xs text-muted-foreground">{k.label}</div>
          </div>
        ))}
      </div>

      <div className="flex gap-2 flex-wrap items-center">
        <div className="relative flex-1 min-w-[200px] max-w-md">
          <Search
            size={16}
            className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            className="input-base ps-9"
            placeholder={tr(
              "دوّر بالاسم أو الموبايل أو الإيميل",
              "Search name, phone or email",
            )}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <select
          className="input-base w-auto"
          value={lecture}
          onChange={(e) => setLecture(e.target.value)}
        >
          <option value="all">{tr("كل المحاضرات", "All lectures")}</option>
          {lectures.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
        <select
          className="input-base w-auto"
          value={result}
          onChange={(e) => setResult(e.target.value)}
        >
          <option value="all">{tr("كل النتائج", "All results")}</option>
          <option value="ok">{resultLabel("ok")}</option>
          <option value="wrong_code">{resultLabel("wrong_code")}</option>
          <option value="taken">{resultLabel("taken")}</option>
        </select>
        <button
          onClick={() => void load()}
          className="btn-ghost text-sm inline-flex items-center gap-2"
        >
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          {tr("تحديث", "Refresh")}
        </button>
        <button
          onClick={exportCsv}
          disabled={!shown.length}
          className="btn-primary text-sm inline-flex items-center gap-2 disabled:opacity-50"
        >
          <Download size={16} /> CSV
        </button>
      </div>

      <div className="card-base overflow-x-auto">
        {loading && rows.length === 0 ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="animate-spin text-primary" />
          </div>
        ) : shown.length === 0 ? (
          <p className="p-8 text-center text-muted-foreground">
            {tr("مفيش Leads لسه.", "No leads yet.")}
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-muted-foreground">
                <th className="text-start p-3">{tr("الاسم", "Name")}</th>
                <th className="text-start p-3">{tr("الموبايل", "Phone")}</th>
                <th className="text-start p-3">{tr("الإيميل", "Email")}</th>
                <th className="text-start p-3">{tr("المحاضرة", "Lecture")}</th>
                <th className="text-start p-3">{tr("النتيجة", "Result")}</th>
                <th className="text-start p-3">{tr("الوقت", "Time")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="p-3 font-bold">{r.full_name}</td>
                  <td className="p-3" dir="ltr">
                    <a
                      href={`https://wa.me/${waNumber(r.phone)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-primary hover:underline"
                    >
                      <MessageCircle size={14} /> {r.phone}
                    </a>
                  </td>
                  <td className="p-3" dir="ltr">
                    <a href={`mailto:${r.email}`} className="hover:underline">
                      {r.email}
                    </a>
                  </td>
                  <td className="p-3">
                    {r.lecture_title ?? "—"}
                    {r.share_label && (
                      <span className="block text-xs text-muted-foreground">
                        {r.share_label}
                      </span>
                    )}
                  </td>
                  <td className="p-3">
                    <span
                      className={`text-xs rounded-full px-2 py-0.5 ${
                        r.result === "ok"
                          ? "bg-success/15 text-success"
                          : "bg-destructive/10 text-destructive"
                      }`}
                    >
                      {resultLabel(r.result)}
                    </span>
                  </td>
                  <td className="p-3 whitespace-nowrap">{fmt(r.created_at)}</td>
                  <td className="p-3">
                    <button
                      aria-label={tr("مسح", "Delete")}
                      onClick={() => void remove(r)}
                      className="btn-ghost p-2 text-destructive"
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {rows.length >= PAGE_LIMIT && (
        <p className="text-xs text-muted-foreground">
          {tr(
            `بيظهر آخر ${PAGE_LIMIT} بس.`,
            `Showing the latest ${PAGE_LIMIT} only.`,
          )}
        </p>
      )}
    </div>
  );
}
