import { useLanguage } from "@/contexts/LanguageContext";
import { useVisitorCountry } from "@/hooks/useVisitorCountry";
import { formatPrice, getCheckoutAmountEGP } from "@/lib/pricing";

/** The one session price, in the visitor's currency plus the EGP amount Kashier charges. */
export function SessionPriceNote() {
  const { lang } = useLanguage();
  const { country } = useVisitorCountry();
  const ar = lang === "ar";
  const egp = getCheckoutAmountEGP().toLocaleString(ar ? "ar-EG" : "en-US");
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl bg-secondary/60 px-4 py-3 text-sm">
      <span className="text-muted-foreground">
        {ar ? "سعر الحصة (ساعة)" : "Session price (1 hour)"}
      </span>
      <span className="text-end">
        <strong className="text-primary text-base">
          {formatPrice(country, ar ? "ar" : "en")}
        </strong>
        {country !== "EG" && (
          <span className="block text-[11px] text-muted-foreground">
            {ar ? `يُخصم ${egp} ج.م` : `Charged ${egp} EGP`}
          </span>
        )}
      </span>
    </div>
  );
}
