import { createFileRoute } from "@tanstack/react-router";
import Index from "@/pages/Index";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "OSTAZE أستاذي — Live Online Tutoring with University Tutors & IGCSE" },
      {
        name: "description",
        content:
          "Book live 1-on-1 online sessions with specialist tutors for your university courses, plus IGCSE courses and language lessons. Arabic & English — OSTAZE أستاذي.",
      },
      { property: "og:title", content: "OSTAZE أستاذي — Live Online Tutoring & IGCSE" },
      {
        property: "og:description",
        content:
          "Live 1-on-1 sessions with specialist tutors for university courses, IGCSE and languages, in Arabic and English.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://ostaze.com/" },
      { property: "og:image", content: "https://ostaze.com/og-home.jpg" },
      { name: "twitter:image", content: "https://ostaze.com/og-home.jpg" },
      { name: "twitter:card", content: "summary_large_image" },
      {
        name: "keywords",
        content:
          "أستاذي، استاذي، OSTAZE، IGCSE، دروس خصوصية اونلاين، live online lessons, university tutors",
      },
    ],
    links: [{ rel: "canonical", href: "https://ostaze.com/" }],
  }),
  component: Index,
});
