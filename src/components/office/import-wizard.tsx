"use client";

import { useActionState } from "react";
import { commitImportAction, previewImportAction, type ActionState } from "@/app/actions/office";
import type { Preview } from "@/lib/services/importer";

export function ImportWizard() {
  const [preview, previewAction, previewing] = useActionState<ActionState, FormData>(previewImportAction, undefined);
  const [commit, commitAction, saving] = useActionState<ActionState, FormData>(commitImportAction, undefined);
  const p = preview?.data as Preview | undefined;
  const done = Boolean((commit?.data as { committed?: unknown } | undefined)?.committed);

  return (
    <>
      <form action={previewAction} className="mb-3 flex flex-wrap items-end gap-2">
        <label>What are you importing?
          <select name="kind" defaultValue="students">
            <option value="students">Students with parents</option>
            <option value="teachers">Teachers</option>
          </select>
        </label>
        <label>File (.xlsx or .csv)<input type="file" name="file" accept=".csv,.xlsx" required /></label>
        <button className="btn" disabled={previewing}>{previewing ? "Checking…" : "Check file"}</button>
      </form>
      {preview?.error && <p role="alert" className="text-danger">{preview.error}</p>}

      {p && (
        <>
          <p role="status" className={p.errorCount ? "text-danger" : "text-success"}>{preview?.message}</p>
          <p className="muted mb-2">
            {p.total} row(s): {p.creates} new, {p.updates} update(s){p.newParents !== undefined ? `, ${p.newParents} new parent login(s)` : ""}.
          </p>
          {p.token && !done && (
            <form action={commitAction} className="mb-3">
              <input type="hidden" name="token" value={p.token} />
              <button className="btn" disabled={saving}>{saving ? "Saving…" : `Confirm and save ${p.total} row(s)`}</button>
            </form>
          )}
          {commit?.error && <p role="alert" className="text-danger">{commit.error}</p>}
          {commit?.message && <p role="status" className="mb-3 font-semibold text-success">{commit.message}</p>}
          <table>
            <thead><tr><th>Line</th><th>Row</th><th>Action</th><th>Problems / notes</th></tr></thead>
            <tbody>
              {p.rows.map((r) => (
                <tr key={r.line} className={r.errors.length ? "bg-danger-soft" : undefined}>
                  <td>{r.line}</td>
                  <td>{r.label}</td>
                  <td>{r.action === "create" ? "New" : "Update"}</td>
                  <td>
                    {r.errors.map((e, i) => <div key={i} className="text-danger">✗ {e}</div>)}
                    {r.notes.map((n, i) => <div key={i} className="muted">• {n}</div>)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}
