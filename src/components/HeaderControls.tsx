import { Home, Moon, Sun } from "lucide-react";
import { Link } from "@/lib/router-compat";
import { useTheme } from "@/contexts/ThemeContext";
import { useLanguage } from "@/contexts/LanguageContext";

export const ThemeToggle = () => {
  const { theme, toggleTheme } = useTheme();
  return (
    <button
      onClick={toggleTheme}
      className="w-8 h-8 rounded-full flex items-center justify-center text-foreground/60 hover:text-foreground hover:bg-foreground/10 transition-colors"
      aria-label={
        theme === "light" ? "Switch to dark mode" : "Switch to light mode"
      }
    >
      {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
    </button>
  );
};

export const LanguageToggle = () => {
  const { toggleLang, lang } = useLanguage();
  const option = (active: boolean) =>
    `flex items-center justify-center rounded-full px-3 py-1 text-[11px] font-black tracking-wide transition-all ${
      active
        ? "bg-primary text-primary-foreground shadow-md shadow-primary/20"
        : "text-muted-foreground hover:text-foreground"
    }`;
  return (
    <button
      onClick={toggleLang}
      className="inline-flex items-center bg-card border border-border p-1 rounded-full shadow-sm transition-colors"
      aria-label={lang === "ar" ? "Switch to English" : "التبديل للعربية"}
      title={lang === "ar" ? "English" : "العربية"}
    >
      <span className={option(lang === "ar")}>ع</span>
      <span className="w-px h-3 bg-border/50 mx-1" aria-hidden="true" />
      <span className={option(lang === "en")}>EN</span>
    </button>
  );
};

/** Home link + theme + language, for app pages that replace the public navbar. */
export const AppHeaderControls = () => {
  const { lang } = useLanguage();
  return (
    <div className="flex items-center gap-1.5">
      <Link
        to="/"
        className="w-8 h-8 rounded-full flex items-center justify-center text-foreground/60 hover:text-foreground hover:bg-foreground/10 transition-colors"
        aria-label={lang === "ar" ? "الصفحة الرئيسية" : "Home page"}
        title={lang === "ar" ? "الصفحة الرئيسية" : "Home page"}
      >
        <Home size={16} />
      </Link>
      <ThemeToggle />
      <LanguageToggle />
    </div>
  );
};
