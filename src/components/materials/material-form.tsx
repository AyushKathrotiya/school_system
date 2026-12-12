"use client";

import { useState } from "react";
import type { MaterialType } from "@/db/schema";
import { editMaterialAction, shareMaterialAction } from "@/app/actions/content";
import { AppForm, Check, ChoiceChips, FileInput, Input, Select, SubmitRow, TextArea } from "@/components/forms/app-form";
import { Button } from "@/components/ui/button";

export type MaterialFormLabels = Record<
  | "class" | "subject" | "chapter" | "title" | "type" | "description" | "dueDate" | "file" | "fileHint" | "replaceFile"
  | "video" | "notify" | "submit" | "save" | "saving" | "optional" | "fixedClass",
  string
> & { types: Record<MaterialType, string> };

type Existing = { id: string; type: MaterialType; chapter: string | null; title: string; description: string | null; dueDate: string | null; videoUrl: string | null; fileName: string | null; className: string; subject: string };

export function MaterialForm({
  labels: l,
  classes,
  subjects,
  existing,
}: {
  labels: MaterialFormLabels;
  classes: { id: string; name: string; subjectIds: string[] }[];
  subjects: { id: string; name: string }[];
  existing?: Existing;
}) {
  const [type, setType] = useState<MaterialType>(existing?.type ?? "homework");
  const [classId, setClassId] = useState(classes[0]?.id ?? "");
  const mySubjects = classes.find((c) => c.id === classId)?.subjectIds ?? [];
  const ordered = [...subjects].sort((a, b) => Number(mySubjects.includes(b.id)) - Number(mySubjects.includes(a.id)));
  const t = existing?.type ?? type;

  return (
    <AppForm action={existing ? editMaterialAction : shareMaterialAction}>
      {({ pending }) => (
        <>
          {existing ? (
            <>
              <input type="hidden" name="id" value={existing.id} />
              <p className="rounded-xl bg-tint px-3.5 py-2.5 text-sm">
                <b>{existing.className}</b> · {existing.subject} · {l.types[existing.type]}
                <span className="block text-xs text-muted">{l.fixedClass}</span>
              </p>
            </>
          ) : (
            <>
              <ChoiceChips
                name="type"
                legend={l.type}
                defaultValue={type}
                onChange={(v) => setType(v as MaterialType)}
                options={(["homework", "notes", "video", "test"] as const).map((v) => ({ value: v, label: l.types[v] }))}
              />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Select label={l.class} name="classId" value={classId} onChange={(e) => setClassId(e.target.value)} options={classes.map((c) => ({ value: c.id, label: c.name }))} />
                <Select key={classId} label={l.subject} name="subjectId" defaultValue={ordered[0]?.id} options={ordered.map((s) => ({ value: s.id, label: s.name }))} />
              </div>
            </>
          )}
          <Input label={l.title} name="title" required maxLength={150} defaultValue={existing?.title} />
          <Input label={l.chapter} optional={l.optional} name="chapter" maxLength={120} defaultValue={existing?.chapter ?? ""} />
          <TextArea label={l.description} optional={l.optional} name="description" maxLength={2000} defaultValue={existing?.description ?? ""} />
          {(t === "homework" || t === "test") && <Input label={l.dueDate} optional={l.optional} name="dueDate" type="date" defaultValue={existing?.dueDate ?? ""} />}
          {t === "video" ? (
            <Input label={l.video} name="videoUrl" type="url" inputMode="url" placeholder="https://youtu.be/…" required defaultValue={existing?.videoUrl ?? ""} />
          ) : (
            <FileInput
              label={existing?.fileName ? l.replaceFile : l.file}
              optional={t === "notes" && !existing?.fileName ? undefined : l.optional}
              hint={existing?.fileName ? `${existing.fileName} · ${l.fileHint}` : l.fileHint}
              name="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.ppt,.pptx"
              required={t === "notes" && !existing?.fileName}
            />
          )}
          {!existing && <Check name="notify" label={l.notify} defaultChecked />}
          <SubmitRow>
            <Button type="submit" disabled={pending}>
              {pending ? l.saving : existing ? l.save : l.submit}
            </Button>
          </SubmitRow>
        </>
      )}
    </AppForm>
  );
}
