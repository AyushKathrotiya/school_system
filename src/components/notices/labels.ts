import type { Language } from "@/db/schema";
import { getT } from "@/lib/i18n";
import type { NoticeFormLabels } from "./notice-form";

export function noticeFormLabels(L: Language): NoticeFormLabels {
  const p = getT(L, "post");
  const n = getT(L, "notices");
  const c = getT(L, "common");
  return {
    category: p("category"),
    classes: p("classes"),
    titleEn: p("titleEn"),
    bodyEn: p("bodyEn"),
    translations: p("translations"),
    translationsHint: p("translationsHint"),
    titleHi: p("titleHi"),
    bodyHi: p("bodyHi"),
    titleGu: p("titleGu"),
    bodyGu: p("bodyGu"),
    attachment: p("attachment"),
    attachmentHint: p("attachmentHint"),
    removeAttachment: p("removeAttachment"),
    sendNow: p("sendNow"),
    saveDraft: p("saveDraft"),
    save: p("saveChanges"),
    saving: c("saving"),
    optional: c("optional"),
    wholeSchool: p("wholeSchool"),
    website: p("website"),
    websiteHint: p("websiteHint"),
    pinned: p("pinned"),
    expires: p("expires"),
    expiresHint: p("expiresHint"),
    categories: {
      event: n("categories.event"),
      exam: n("categories.exam"),
      holiday: n("categories.holiday"),
      circular: n("categories.circular"),
      meeting: n("categories.meeting"),
      admissions: n("categories.admissions"),
    },
  };
}
