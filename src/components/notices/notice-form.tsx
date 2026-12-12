"use client";

import { useState } from "react";
import type { NoticeCategory } from "@/db/schema";
import { editNoticeAction, postNoticeAction } from "@/app/actions/content";
import { AppForm, Check, ChoiceChips, FileInput, Input, SubmitRow, TextArea } from "@/components/forms/app-form";
import { Button } from "@/components/ui/button";

export type NoticeFormLabels = Record<
  | "category" | "classes" | "titleEn" | "bodyEn" | "translations" | "translationsHint" | "titleHi" | "bodyHi" | "titleGu" | "bodyGu"
  | "attachment" | "attachmentHint" | "removeAttachment" | "sendNow" | "saveDraft" | "save" | "saving" | "optional"
  | "wholeSchool" | "website" | "websiteHint" | "pinned" | "expires" | "expiresHint",
  string
> & { categories: Record<NoticeCategory, string> };

export type NoticeExisting = {
  id: string;
  category: NoticeCategory;
  titleEn: string;
  bodyEn: string;
  titleHi: string | null;
  bodyHi: string | null;
  titleGu: string | null;
  bodyGu: string | null;
  targetClassIds: string[];
  attachmentName: string | null;
  showOnWebsite: boolean;
  pinned: boolean;
  expiresAt: string | null;
};

/** The clicked button decides: send now or keep as a draft. */
function setIntent(button: HTMLButtonElement, v: "now" | "draft") {
  const input = button.form?.elements.namedItem("intent");
  if (input instanceof HTMLInputElement) input.value = v;
}

/** Create or edit a notice. `office` adds whole-school, website, pin and expiry options. */
export function NoticeForm({
  labels: l,
  categories,
  classes,
  office,
  existing,
}: {
  labels: NoticeFormLabels;
  categories: NoticeCategory[];
  classes: { id: string; name: string }[];
  office?: boolean;
  existing?: NoticeExisting;
}) {
  const [showTr, setShowTr] = useState(!!(existing?.titleHi || existing?.titleGu));
  return (
    <AppForm action={existing ? editNoticeAction : postNoticeAction}>
      {({ pending }) => (
        <>
          {existing && <input type="hidden" name="id" value={existing.id} />}
          <input type="hidden" name="intent" defaultValue="now" />
          <ChoiceChips name="category" legend={l.category} defaultValue={existing?.category ?? (office ? "circular" : "meeting")} options={categories.map((c) => ({ value: c, label: l.categories[c] }))} />
          <div>
            <ChoiceChips
              name="targetClassIds"
              legend={office ? `${l.classes} (${l.wholeSchool})` : l.classes}
              multiple
              defaultValue={existing?.targetClassIds ?? (office || classes.length !== 1 ? [] : [classes[0].id])}
              options={classes.map((c) => ({ value: c.id, label: c.name }))}
            />
          </div>
          <Input label={l.titleEn} name="titleEn" required maxLength={150} defaultValue={existing?.titleEn} />
          <TextArea label={l.bodyEn} name="bodyEn" required rows={6} maxLength={5000} defaultValue={existing?.bodyEn} />

          <div className="rounded-xl border border-line">
            <button type="button" onClick={() => setShowTr((s) => !s)} aria-expanded={showTr} className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold text-primary">
              {l.translations}
              <span aria-hidden className={showTr ? "rotate-180 transition" : "transition"}>⌄</span>
            </button>
            <div className={showTr ? "space-y-4 border-t border-line p-4" : "hidden"}>
              <p className="text-xs text-muted">{l.translationsHint}</p>
              <Input label={l.titleHi} name="titleHi" lang="hi" maxLength={150} defaultValue={existing?.titleHi ?? ""} />
              <TextArea label={l.bodyHi} name="bodyHi" lang="hi" maxLength={5000} defaultValue={existing?.bodyHi ?? ""} />
              <Input label={l.titleGu} name="titleGu" lang="gu" maxLength={150} defaultValue={existing?.titleGu ?? ""} />
              <TextArea label={l.bodyGu} name="bodyGu" lang="gu" maxLength={5000} defaultValue={existing?.bodyGu ?? ""} />
            </div>
          </div>

          <FileInput label={l.attachment} optional={l.optional} hint={existing?.attachmentName ? `${existing.attachmentName} · ${l.attachmentHint}` : l.attachmentHint} name="attachment" accept="application/pdf,.pdf" />
          {existing?.attachmentName && <Check name="removeAttachment" label={l.removeAttachment} />}

          {office && (
            <div className="space-y-3 rounded-xl bg-tint p-4">
              <Check name="showOnWebsite" label={l.website} hint={l.websiteHint} defaultChecked={existing?.showOnWebsite} />
              <Check name="pinned" label={l.pinned} defaultChecked={existing?.pinned} />
              <Input label={l.expires} optional={l.optional} hint={l.expiresHint} name="expiresAt" type="date" defaultValue={existing?.expiresAt ?? ""} />
            </div>
          )}

          <SubmitRow>
            {existing ? (
              <Button type="submit" disabled={pending}>
                {pending ? l.saving : l.save}
              </Button>
            ) : (
              <>
                <Button type="submit" disabled={pending} onClick={(e) => setIntent(e.currentTarget, "now")}>
                  {pending ? l.saving : l.sendNow}
                </Button>
                <Button type="submit" variant="secondary" disabled={pending} onClick={(e) => setIntent(e.currentTarget, "draft")}>
                  {l.saveDraft}
                </Button>
              </>
            )}
          </SubmitRow>
        </>
      )}
    </AppForm>
  );
}
