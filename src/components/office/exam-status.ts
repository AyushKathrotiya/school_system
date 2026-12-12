export const EXAM_STATUS: Record<string, { label: string; tone: "neutral" | "primary" | "warn" | "success" }> = {
  draft: { label: "Not started", tone: "neutral" },
  open: { label: "Marks being entered", tone: "primary" },
  locked: { label: "Ready to publish", tone: "warn" },
  published: { label: "Published", tone: "success" },
};
