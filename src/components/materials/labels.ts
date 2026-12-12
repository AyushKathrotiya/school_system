import type { Language } from "@/db/schema";
import { getT } from "@/lib/i18n";
import type { MaterialFormLabels } from "./material-form";

export function materialFormLabels(L: Language): MaterialFormLabels {
  const s = getT(L, "share");
  const m = getT(L, "materials");
  const c = getT(L, "common");
  return {
    class: s("class"),
    subject: s("subject"),
    chapter: s("chapter"),
    title: s("titleField"),
    type: s("type"),
    description: s("description"),
    dueDate: s("dueDate"),
    file: s("file"),
    fileHint: s("fileHint"),
    replaceFile: s("replaceFile"),
    video: s("video"),
    notify: s("notify"),
    submit: s("submit"),
    save: s("save"),
    saving: c("saving"),
    optional: c("optional"),
    fixedClass: s("fixedClass"),
    types: { notes: m("types.notes"), video: m("types.video"), homework: m("types.homework"), test: m("types.test") },
  };
}
