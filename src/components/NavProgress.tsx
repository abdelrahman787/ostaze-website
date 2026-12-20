import { useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";

/**
 * Thin top bar while the next page loads, so a tap on a link answers right
 * away instead of looking frozen until the page swaps. Shows only when the
 * load takes longer than a blink.
 */
const NavProgress = () => {
  const pending = useRouterState({ select: (s) => s.status === "pending" });
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!pending) {
      setVisible(false);
      return;
    }
    const id = window.setTimeout(() => setVisible(true), 120);
    return () => window.clearTimeout(id);
  }, [pending]);

  if (!visible) return null;
  return (
    <div
      role="progressbar"
      aria-label="Loading"
      className="fixed inset-x-0 top-0 z-[100] h-0.5 overflow-hidden bg-primary/20"
    >
      <div className="h-full w-1/3 bg-primary animate-nav-progress" />
    </div>
  );
};

export default NavProgress;
