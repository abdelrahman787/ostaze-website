export function PaymentTestModeBanner({ mode }: { mode?: string | null }) {
  if (mode !== "test") return null;

  return (
    <div className="w-full bg-orange-100 border-b border-orange-300 px-4 py-2 text-center text-sm text-orange-800">
      Kashier test mode — no real money was charged.
    </div>
  );
}
