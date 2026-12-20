import { createFileRoute, notFound } from "@tanstack/react-router";
import { getIgcseCourse } from "@/lib/igcse.functions";
import IgcseCourseDetail from "@/pages/IgcseCourseDetail";
import NotFound from "@/pages/NotFound";

export const Route = createFileRoute("/igcse/$courseId")({
  loader: async ({ params }) => {
    if (!/^[a-z0-9-]{1,80}$/.test(params.courseId)) throw notFound();
    const course = await getIgcseCourse({ data: { id: params.courseId } });
    if (!course) throw notFound();
    return { course };
  },
  head: ({ loaderData }) => {
    const course = loaderData?.course;
    const title = course
      ? `${course.title} — IGCSE | OSTAZE`
      : "IGCSE Course Not Found | OSTAZE";
    const description = course
      ? `View the ${course.title} online course, instructor, course outline and enrollment details.`
      : "The requested IGCSE course could not be found.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
        ...(!course
          ? [{ name: "robots", content: "noindex,nofollow" }]
          : []),
      ],
    };
  },
  component: IgcseCourseRoute,
  notFoundComponent: NotFound,
});

function IgcseCourseRoute() {
  const { course } = Route.useLoaderData();
  return <IgcseCourseDetail course={course} />;
}