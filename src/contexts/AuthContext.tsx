import { getAuthCallbackUrl } from "@/lib/passwordRecovery";
import {
  createContext,
  useContext,
  useState,
  useEffect,
  ReactNode,
} from "react";
// Sign-in library loads after first paint so it stays out of every page's first download.
const getSb = () =>
  import("@/integrations/supabase/client").then((m) => m.supabase);
import type { User as SupabaseUser } from "@supabase/supabase-js";

interface AppUser {
  id: string;
  name: string;
  email: string;
  role: "student" | "teacher" | "admin";
  avatar?: string;
  roleResolved?: boolean;
  emailVerified?: boolean;
  /** Signed in with a temporary password that must be replaced. */
  mustChangePassword?: boolean;
}

interface AuthContextType {
  user: AppUser | null;
  isLoggedIn: boolean;
  loading: boolean;
  login: (email: string, password: string) => Promise<{ error?: string }>;
  register: (
    email: string,
    password: string,
    fullName: string,
    accountType: string,
    timezone?: string,
  ) => Promise<{ error?: string }>;
  logout: () => Promise<void>;
  updateProfile: (data: {
    full_name?: string;
    bio?: string;
    phone?: string;
    price?: number;
  }) => Promise<{ error?: string }>;
  changePassword: (
    currentPassword: string,
    newPassword: string,
  ) => Promise<{ error?: string }>;
  resendVerificationEmail: () => Promise<{ error?: string }>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  isLoggedIn: false,
  loading: true,
  login: async () => ({}),
  register: async () => ({}),
  logout: async () => {},
  updateProfile: async () => ({}),
  changePassword: async () => ({}),
  resendVerificationEmail: async () => ({}),
});

export const useAuth = () => useContext(AuthContext);

// Parallelizes role + profile fetch: 2 concurrent queries instead of 2-3 sequential ones
async function buildAppUser(supaUser: SupabaseUser): Promise<AppUser> {
  const supabase = await getSb();
  const [roleResult, profileResult] = await Promise.all([
    supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", supaUser.id)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("full_name, avatar_url, account_type")
      .eq("user_id", supaUser.id)
      .maybeSingle(),
  ]);

  let role: "student" | "teacher" | "admin" = "student";
  if (
    roleResult.data?.role === "admin" ||
    roleResult.data?.role === "moderator"
  ) {
    role = "admin";
  } else if (profileResult.data?.account_type === "teacher") {
    role = "teacher";
  }

  return {
    id: supaUser.id,
    name:
      profileResult.data?.full_name || supaUser.user_metadata?.full_name || "",
    email: supaUser.email || "",
    role,
    avatar: profileResult.data?.avatar_url || undefined,
    roleResolved: true,
    emailVerified: !!supaUser.email_confirmed_at,
    mustChangePassword: supaUser.app_metadata?.must_change_password === true,
  };
}

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<AppUser | null>(null);
  // Starts true on server and browser alike, so no signed-out UI flashes before the session is read.
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // The recovery callback owns its one-time PKCE exchange. Loading the normal
    // client here would make two clients race to consume the same code.
    if (window.location.pathname === "/auth/callback") {
      setLoading(false);
      return;
    }
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    void getSb().then((supabase) => {
      if (cancelled) return;
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event, session) => {
        if (session?.user) {
          const su = session.user;
          // Token refreshes (tab focus, hourly) keep the same identity: leave the
          // user object untouched so open pages and filled forms are not reset.
          if (event === "TOKEN_REFRESHED") {
            setLoading(false);
            return;
          }
          setUser((prev) =>
            prev && prev.id === su.id
              ? prev
              : {
                  id: su.id,
                  name: su.user_metadata?.full_name || "",
                  email: su.email || "",
                  role: "student",
                  emailVerified: !!su.email_confirmed_at,
                },
          );
          buildAppUser(su).then((appUser) =>
            setUser((prev) =>
              prev &&
              prev.id === appUser.id &&
              prev.role === appUser.role &&
              prev.name === appUser.name &&
              prev.email === appUser.email &&
              prev.avatar === appUser.avatar &&
              prev.emailVerified === appUser.emailVerified &&
              prev.roleResolved === appUser.roleResolved &&
              prev.mustChangePassword === appUser.mustChangePassword
                ? prev
                : appUser,
            ),
          );
        } else {
          setUser((prev) => (prev === null ? prev : null));
        }
        setLoading(false);
      });
      unsubscribe = () => subscription.unsubscribe();
    });

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  const login = async (email: string, password: string) => {
    const supabase = await getSb();
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) return { error: error.message };
    return {};
  };

  const register = async (
    email: string,
    password: string,
    fullName: string,
    accountType: string,
    timezone?: string,
  ) => {
    const supabase = await getSb();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName, account_type: accountType, timezone },
        emailRedirectTo: getAuthCallbackUrl(window.location.origin),
      },
    });
    if (error) return { error: error.message };

    // Upsert profile row with timezone (a DB trigger may have already created it)
    if (data.user) {
      await supabase.from("profiles").upsert(
        {
          user_id: data.user.id,
          full_name: fullName,
          account_type: accountType,
          ...(timezone ? { timezone } : {}),
        },
        { onConflict: "user_id" },
      );
    }
    return {};
  };

  const logout = async () => {
    const supabase = await getSb();
    await supabase.auth.signOut();
    setUser(null);
  };

  const updateProfile = async (data: {
    full_name?: string;
    bio?: string;
    phone?: string;
    price?: number;
  }) => {
    const supabase = await getSb();
    if (!user) return { error: "Not logged in" };
    try {
      // Build the profiles update payload (only include defined fields)
      const profileData: { full_name?: string; bio?: string; phone?: string } =
        {};
      if (data.full_name !== undefined) profileData.full_name = data.full_name;
      if (data.bio !== undefined) profileData.bio = data.bio;
      if (data.phone !== undefined) profileData.phone = data.phone;

      if (Object.keys(profileData).length > 0) {
        const { error } = await supabase
          .from("profiles")
          .update(profileData)
          .eq("user_id", user.id);
        if (error) return { error: error.message };
      }

      // Update price in teacher_profiles if provided
      if (data.price !== undefined) {
        const { data: existingTp } = await supabase
          .from("teacher_profiles")
          .select("id")
          .eq("user_id", user.id)
          .maybeSingle();

        if (existingTp) {
          const { error } = await supabase
            .from("teacher_profiles")
            .update({ price: data.price })
            .eq("user_id", user.id);
          if (error) return { error: error.message };
        } else {
          const { error } = await supabase
            .from("teacher_profiles")
            .insert({ user_id: user.id, price: data.price });
          if (error) return { error: error.message };
        }
      }

      // Reflect name change locally without waiting for a re-fetch
      if (data.full_name !== undefined) {
        setUser((prev) => (prev ? { ...prev, name: data.full_name! } : null));
      }
      return {};
    } catch (caught) {
      const e = caught as Error;
      return { error: e.message };
    }
  };

  const changePassword = async (
    currentPassword: string,
    newPassword: string,
  ) => {
    const supabase = await getSb();
    if (!user) return { error: "Not logged in" };
    // Re-authenticate to verify current password before updating
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    });
    if (signInError) return { error: "current_password_wrong" };
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) return { error: error.message };
    return {};
  };

  const resendVerificationEmail = async () => {
    const supabase = await getSb();
    if (!user) return { error: "Not logged in" };
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: user.email,
    });
    if (error) return { error: error.message };
    return {};
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoggedIn: !!user,
        loading,
        login,
        register,
        logout,
        updateProfile,
        changePassword,
        resendVerificationEmail,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
