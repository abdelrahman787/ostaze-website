import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { sendWapilotText } from "../_shared/wapilot.ts";
import { hasAal2, MFA_REQUIRED_MESSAGE } from "../_shared/mfa.ts";
import {
  INVITE_DAYS,
  newTutorInvite,
  tutorInviteUrl,
} from "../_shared/tutorInvite.ts";

const SITE_ORIGINS = new Set([
  "https://ostaze.com",
  "https://www.ostaze.com",
  "https://test.ostaze.com",
]);

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

type AdminClient = ReturnType<typeof createClient>;

/** Case-insensitive lookup across every page of users (listUsers pages at 50). */
async function findUserByEmail(admin: AdminClient, email: string) {
  const wanted = email.trim().toLowerCase();
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: 1000,
    });
    if (error) throw error;
    const found = data.users.find((u) => u.email?.toLowerCase() === wanted);
    if (found) return found;
    if (data.users.length < 1000) return null;
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // Verify caller is admin
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("No authorization header");

    const token = authHeader.replace("Bearer ", "");
    const {
      data: { user: caller },
      error: authError,
    } = await supabaseAdmin.auth.getUser(token);
    if (authError || !caller) throw new Error("Unauthorized");

    const { data: callerRole } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", caller.id)
      .eq("role", "admin")
      .single();

    if (!callerRole) throw new Error("Only admins can manage roles");
    if (!hasAal2(authHeader)) throw new Error(MFA_REQUIRED_MESSAGE);

    const body = await req.json();
    const { action } = body;

    // Only the owner may act on the owner account (role, profile, teacher data).
    const { data: owners } = await supabaseAdmin
      .from("owner_accounts")
      .select("user_id");
    const ownerIds = new Set((owners ?? []).map((o) => o.user_id as string));
    if (!ownerIds.has(caller.id) && ownerIds.size > 0) {
      let targetId: string | undefined =
        typeof body.user_id === "string" ? body.user_id : undefined;
      if (!targetId && typeof body.email === "string") {
        targetId = (await findUserByEmail(supabaseAdmin, body.email))?.id;
      }
      if (targetId && ownerIds.has(targetId))
        throw new Error("The owner account cannot be modified");
    }

    if (action === "create_teacher") {
      const { email, password, full_name, university, subjects, price } = body;
      if (!email || !password || !full_name)
        throw new Error("الاسم والإيميل وكلمة المرور مطلوبة");

      // Create user via admin API
      const { data: newUser, error: createError } =
        await supabaseAdmin.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { full_name, account_type: "teacher" },
        });
      if (createError) throw createError;

      const userId = newUser.user.id;

      // Update profile to teacher
      await supabaseAdmin
        .from("profiles")
        .update({ account_type: "teacher", full_name })
        .eq("user_id", userId);

      // Create teacher_profile
      await supabaseAdmin.from("teacher_profiles").insert({
        user_id: userId,
        verified: true,
        university: university || null,
        subjects: subjects || [],
        price: price || 0,
      });

      return new Response(
        JSON.stringify({
          message: "تم إنشاء حساب المعلم بنجاح",
          user_id: userId,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (action === "approve_tutor") {
      const { email, password, full_name, phone, university, subjects } = body;
      if (!email || !full_name) throw new Error("الاسم والإيميل مطلوبان");

      const existing = await findUserByEmail(supabaseAdmin, String(email));

      let userId: string;
      let created = false;

      if (existing) {
        userId = existing.id;
      } else {
        if (!password || String(password).length < 8)
          throw new Error("كلمة مرور مؤقتة غير صالحة");
        const { data: newUser, error: createError } =
          await supabaseAdmin.auth.admin.createUser({
            email,
            password,
            email_confirm: true,
            user_metadata: { full_name, account_type: "teacher" },
          });
        if (createError) throw createError;
        userId = newUser.user.id;
        created = true;
      }

      await supabaseAdmin
        .from("profiles")
        .update({
          account_type: "teacher",
          full_name,
          phone: phone || null,
          onboarding_completed: false,
        })
        .eq("user_id", userId);

      // The specialization the tutor applied with is their displayed field
      // until an admin picks another one.
      const applied =
        Array.isArray(subjects) && typeof subjects[0] === "string"
          ? subjects[0].trim() || null
          : null;
      const { data: existingTP } = await supabaseAdmin
        .from("teacher_profiles")
        .select("id, major")
        .eq("user_id", userId)
        .maybeSingle();

      if (existingTP) {
        await supabaseAdmin
          .from("teacher_profiles")
          .update({
            verified: true,
            university: university || null,
            subjects: subjects || [],
            ...(existingTP.major ? {} : { major: applied, major_en: applied }),
          })
          .eq("user_id", userId);
      } else {
        const { error: tpError } = await supabaseAdmin
          .from("teacher_profiles")
          .insert({
            user_id: userId,
            verified: true,
            university: university || null,
            subjects: subjects || [],
            major: applied,
            major_en: applied,
            price: 0,
          });
        if (tpError) throw tpError;
      }

      // Activation link on the site the admin approved from (test or live).
      const origin = req.headers.get("origin") ?? "";
      const siteUrl = SITE_ORIGINS.has(origin)
        ? origin
        : (Deno.env.get("PUBLIC_SITE_URL") || "https://ostaze.com").replace(
            /\/$/,
            "",
          );
      // An account that already signed in keeps its password: an application
      // naming someone else's email must never hand out a way into it.
      let activationUrl: string | null = null;
      if (!existing?.last_sign_in_at) {
        const { token: inviteToken, invite } = await newTutorInvite();
        const { error: inviteErr } =
          await supabaseAdmin.auth.admin.updateUserById(userId, {
            app_metadata: { tutor_invite: invite },
          });
        if (inviteErr) throw inviteErr;
        activationUrl = tutorInviteUrl(siteUrl, userId, inviteToken);
      }

      let whatsappError: string | null = null;
      if (phone) {
        try {
          await sendWapilotText(
            phone,
            (activationUrl
              ? [
                  `مرحبًا ${full_name}`,
                  "تم قبول طلب انضمامك إلى فريق معلمي أستاذي.",
                  "افتح الرابط ده، اختار كلمة مرور جديدة، وهتدخل حسابك على طول:",
                  activationUrl,
                  "",
                  `الرابط صالح ${INVITE_DAYS} أيام ولمرة واحدة.`,
                ]
              : [
                  `مرحبًا ${full_name}`,
                  "تم قبول طلب انضمامك إلى فريق معلمي أستاذي.",
                  "ادخل حسابك بنفس الإيميل وكلمة المرور اللي بتستخدمهم:",
                  `${siteUrl}/login`,
                ]
            ).join("\n"),
          );
        } catch (error) {
          whatsappError =
            error instanceof Error ? error.message : String(error);
          console.error("Teacher approval WhatsApp failed:", whatsappError);
        }
      } else {
        whatsappError = "Teacher has no phone number.";
      }

      return new Response(
        JSON.stringify({
          message: created
            ? "تم إنشاء حساب المعلم"
            : "تمت ترقية الحساب الحالي إلى معلم",
          user_id: userId,
          created,
          whatsapp_error: whatsappError,
          activation_url: activationUrl,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (action === "add_role") {
      const { email, role } = body;
      if (!email || !role) throw new Error("Email and role are required");
      if (!["admin", "moderator"].includes(role))
        throw new Error("Invalid role");

      const targetUser = await findUserByEmail(supabaseAdmin, String(email));
      if (!targetUser)
        throw new Error("المستخدم غير موجود بهذا البريد الإلكتروني");

      const { data: existing } = await supabaseAdmin
        .from("user_roles")
        .select("id")
        .eq("user_id", targetUser.id)
        .eq("role", role)
        .single();

      if (existing) throw new Error("المستخدم يملك هذا الدور بالفعل");

      const { error: insertError } = await supabaseAdmin
        .from("user_roles")
        .insert({ user_id: targetUser.id, role });

      if (insertError) throw insertError;

      return new Response(
        JSON.stringify({
          message: "تمت إضافة الدور بنجاح",
          user_id: targetUser.id,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (action === "remove_role") {
      const { user_id, role } = body;
      if (!user_id || !role) throw new Error("user_id and role are required");

      if (user_id === caller.id && role === "admin") {
        throw new Error("لا يمكنك إزالة دور المدير من نفسك");
      }

      const { error: deleteError } = await supabaseAdmin
        .from("user_roles")
        .delete()
        .eq("user_id", user_id)
        .eq("role", role);

      if (deleteError) throw deleteError;

      return new Response(
        JSON.stringify({ message: "تمت إزالة الدور بنجاح" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (action === "add_teacher") {
      const { user_id } = body;
      if (!user_id) throw new Error("user_id is required");

      const { error: profileError } = await supabaseAdmin
        .from("profiles")
        .update({ account_type: "teacher" })
        .eq("user_id", user_id);

      if (profileError) throw profileError;

      const { data: existingTP } = await supabaseAdmin
        .from("teacher_profiles")
        .select("id")
        .eq("user_id", user_id)
        .single();

      if (!existingTP) {
        const { error: tpError } = await supabaseAdmin
          .from("teacher_profiles")
          .insert({ user_id, verified: true });

        if (tpError) throw tpError;
      }

      return new Response(
        JSON.stringify({ message: "تمت إضافة المعلم بنجاح" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    throw new Error("Invalid action");
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    return new Response(JSON.stringify({ error: msg }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
