// Placeholder for tutors without a profile picture: their initial on a brand
// tint, never a stock photo (a real-looking face that isn't them misleads
// students).

const TINTS = ["#F04E0F", "#E8590C", "#C2410C", "#B45309", "#9A3412"];

const hash = (input: string): number => {
  let h = 0;
  for (let i = 0; i < input.length; i++) h = (h * 31 + input.charCodeAt(i)) | 0;
  return Math.abs(h);
};

export const getTeacherAvatar = (
  teacherId: string,
  fullName: string,
): string => {
  const initial = (fullName.trim()[0] ?? "?").toUpperCase();
  const tint = TINTS[hash(teacherId) % TINTS.length];
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80">` +
    `<rect width="80" height="80" fill="${tint}"/>` +
    `<text x="40" y="40" dy=".35em" text-anchor="middle" fill="#fff" ` +
    `font-family="Tajawal,Cairo,Arial,sans-serif" font-size="36" font-weight="700">` +
    `${initial.replace(/[<>&"]/g, "")}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};
