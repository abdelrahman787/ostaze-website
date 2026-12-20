import { createFileRoute } from "@tanstack/react-router";
import TutorWelcome from "@/pages/TutorWelcome";

export const Route = createFileRoute("/welcome")({
  component: TutorWelcome,
  head: () => ({
    meta: [
      { title: "Activate Tutor Account | OSTAZE" },
      {
        name: "description",
        content: "Activate your OSTAZE tutor account.",
      },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});
