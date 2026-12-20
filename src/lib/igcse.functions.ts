// Public, read-only IGCSE catalog. Uses the publishable key, so the database
// rules decide visibility (only published courses). Tutor names come from the
// safe public-profile RPC.
import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export type IgSubject = { id: string; name_en: string; name_ar: string };
export type IgTutor = {
  user_id: string;
  name: string;
  name_ar: string;
  avatar_url: string | null;
  bio: string | null;
  bio_en: string | null;
};
export type IgCourseDTO = {
  id: string;
  title: string;
  title_ar: string | null;
  board: string;
  price_egp: number;
  start_date: string | null;
  topics: string[];
  subject: IgSubject;
  teacher: IgTutor | null;
};

function publicClient() {
  const url = process.env["SUPABASE_URL"] || import.meta.env.VITE_SUPABASE_URL;
  const key =
    process.env["SUPABASE_PUBLISHABLE_KEY"] ||
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, storage: undefined },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`)
          h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
}

async function loadCourses(id?: string): Promise<IgCourseDTO[]> {
  const sb = publicClient();
  let q = sb
    .from("igcse_courses")
    .select(
      "id,title,title_ar,board,price_egp,start_date,topics,teacher_id,sort_order,igcse_subjects(id,name_en,name_ar)",
    )
    .eq("is_published", true)
    .order("sort_order")
    .order("title");
  if (id) q = q.eq("id", id);
  const { data, error } = await q;
  if (error) {
    console.error("igcse courses", error.message);
    return [];
  }
  const ids = [
    ...new Set(data.map((c) => c.teacher_id).filter((x): x is string => !!x)),
  ];
  const tutors = new Map<string, IgTutor>();
  if (ids.length) {
    const { data: profs } = await sb.rpc("get_public_profiles", {
      _user_ids: ids,
    });
    for (const p of profs ?? []) {
      tutors.set(p.user_id, {
        user_id: p.user_id,
        name: p.full_name_en || p.full_name || "",
        name_ar: p.full_name || p.full_name_en || "",
        avatar_url: p.avatar_url,
        bio: p.bio,
        bio_en: p.bio_en,
      });
    }
  }
  return data.map((c) => ({
    id: c.id,
    title: c.title,
    title_ar: c.title_ar,
    board: c.board,
    price_egp: Number(c.price_egp),
    start_date: c.start_date,
    topics: c.topics ?? [],
    subject: c.igcse_subjects as unknown as IgSubject,
    teacher: c.teacher_id ? (tutors.get(c.teacher_id) ?? null) : null,
  }));
}

export const getIgcseCatalog = createServerFn({ method: "GET" }).handler(
  async () => loadCourses(),
);

export const getIgcseCourse = createServerFn({ method: "GET" })
  .inputValidator((d: { id: string }) => {
    if (!/^[a-z0-9-]{1,80}$/.test(d.id)) throw new Error("bad id");
    return d;
  })
  .handler(async ({ data }) => (await loadCourses(data.id))[0] ?? null);
