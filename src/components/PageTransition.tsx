import { useLocation } from "@/lib/router-compat";
import { ReactElement, useEffect, useRef } from "react";

interface Props {
  children: ReactElement;
}

/**
 * Lightweight CSS-only page-transition wrapper (no framer-motion in the
 * critical bundle). Fades content in on every pathname change and respects
 * prefers-reduced-motion via CSS.
 *
 * The animation is restarted on the same element (class off, reflow, class
 * on): changing a `key` would unmount and remount the whole page, so every
 * navigation would build the new page twice and fetch its data twice.
 */
const PageTransition = ({ children }: Props) => {
  const location = useLocation();
  const ref = useRef<HTMLDivElement>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const el = ref.current;
    if (!el) return;
    el.classList.remove("animate-page-in");
    void el.offsetWidth; // restart the CSS animation
    el.classList.add("animate-page-in");
  }, [location.pathname]);

  return (
    <div ref={ref} className="min-h-screen animate-page-in">
      {children}
    </div>
  );
};

export default PageTransition;
