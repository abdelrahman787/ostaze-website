import { createFileRoute } from "@tanstack/react-router";
import SharedLecture from "@/pages/SharedLecture";

// Recorded lecture shared by link + code (admin "Recorded lectures" tab).
export const Route = createFileRoute("/l/$slug")({
  component: SharedLectureRoute,
  head: () => ({
    meta: [
      { title: "Lecture | OSTAZE" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});

function SharedLectureRoute() {
  const { slug } = Route.useParams();
  return <SharedLecture slug={slug} />;
}
