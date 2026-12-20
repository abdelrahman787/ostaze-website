import { useEffect, useRef, useState } from "react";
import { Loader2, Search, UserRound, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/contexts/LanguageContext";

export interface StudentContact {
  user_id: string;
  full_name: string | null;
  phone: string | null;
  email: string | null;
}

/** Searchable list of registered students (name, phone or email); admin + MFA. */
export default function StudentPicker({
  value,
  onChange,
}: {
  value: StudentContact | null;
  onChange: (student: StudentContact | null) => void;
}) {
  const { tr } = useLanguage();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<StudentContact[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      const { data } = await supabase.rpc("admin_search_students", {
        _q: query.trim() || undefined,
      });
      if (!cancelled) {
        setResults((data as StudentContact[]) || []);
        setLoading(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, open]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node))
        setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  if (value)
    return (
      <div className="input-base !py-2 text-sm flex items-center gap-2 md:col-span-2">
        <UserRound size={16} className="text-primary shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="font-bold truncate">{value.full_name || "—"}</div>
          <div className="text-xs text-muted-foreground truncate" dir="ltr">
            {[value.phone, value.email].filter(Boolean).join(" · ") ||
              tr("لا توجد بيانات تواصل", "No contact details")}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onChange(null)}
          className="text-muted-foreground hover:text-destructive"
          aria-label={tr("تغيير الطالب", "Change student")}
        >
          <X size={16} />
        </button>
      </div>
    );

  return (
    <div ref={boxRef} className="relative md:col-span-2">
      <div className="relative">
        <Search
          size={15}
          className="absolute top-1/2 -translate-y-1/2 start-3 text-muted-foreground"
        />
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder={tr(
            "ابحث عن الطالب بالاسم أو الرقم أو الإيميل",
            "Search students by name, phone or email",
          )}
          className="input-base !py-2.5 !ps-9 text-sm w-full"
        />
      </div>
      {open && (
        <div className="absolute z-20 mt-1 w-full max-h-72 overflow-y-auto rounded-xl border border-border bg-card shadow-lg">
          {loading ? (
            <div className="flex justify-center py-3">
              <Loader2 size={16} className="animate-spin text-primary" />
            </div>
          ) : results.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-3">
              {tr(
                "مفيش طالب مسجّل بالبيانات دي. لازم الطالب يسجّل على الموقع الأول.",
                "No registered student matches. The student has to sign up on the site first.",
              )}
            </p>
          ) : (
            results.map((s) => (
              <button
                key={s.user_id}
                type="button"
                onClick={() => {
                  onChange(s);
                  setOpen(false);
                  setQuery("");
                }}
                className="w-full text-start px-3 py-2 hover:bg-secondary/60 border-b border-border last:border-0"
              >
                <div className="text-sm font-bold">{s.full_name || "—"}</div>
                <div className="text-xs text-muted-foreground" dir="ltr">
                  {[s.phone, s.email].filter(Boolean).join(" · ")}
                </div>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
