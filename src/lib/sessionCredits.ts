import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export interface SessionCreditBalance {
  /** Oldest credit with sessions left (booked first), or null. */
  creditId: string | null;
  /** Sessions left across all of the student's credits. */
  remaining: number;
}

/** Paid sessions a student can still book (granted by the payment webhook). */
export async function getSessionCreditBalance(
  studentId: string,
): Promise<SessionCreditBalance> {
  const { data } = await supabase
    .from("session_credits")
    .select("id, total, used")
    .eq("student_id", studentId)
    .order("created_at", { ascending: true });
  const open = (data || []).filter((c) => c.used < c.total);
  return {
    creditId: open[0]?.id ?? null,
    remaining: open.reduce((sum, c) => sum + (c.total - c.used), 0),
  };
}

export function useSessionCredits(studentId: string | null | undefined) {
  const [balance, setBalance] = useState<SessionCreditBalance>({
    creditId: null,
    remaining: 0,
  });
  const refresh = useCallback(async () => {
    if (!studentId) return;
    setBalance(await getSessionCreditBalance(studentId));
  }, [studentId]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  return { ...balance, refresh };
}

export interface CreditBookingInput {
  creditId: string;
  teacherId: string | null;
  subject: string | null;
  date: string;
  time: string;
  notes: string | null;
}

/** Books one session from a credit; the database checks ownership and balance. */
export async function bookSessionWithCredit(
  input: CreditBookingInput,
): Promise<string> {
  const { data, error } = await supabase.rpc("book_session_with_credit", {
    _credit_id: input.creditId,
    _teacher_id: input.teacherId,
    _subject: input.subject,
    _date: input.date,
    _time: input.time,
    _notes: input.notes,
  });
  if (error) throw error;
  return data as string;
}
