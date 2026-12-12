import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { myChildren } from "@/lib/parent";
import { myResults } from "@/lib/services/exams";
import { formatDate, getT } from "@/lib/i18n";
import { MobileShell, ScreenBody, SubHeader } from "@/components/shell/mobile-shell";
import { Card, SectionTitle } from "@/components/ui/card";
import { Empty } from "@/components/ui/bits";
import { IconAward, IconDownload } from "@/components/ui/icons";
import { Pill } from "@/components/ui/pill";
import { ScreenSkeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Results" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const user = await requireUser(["parent"]);
  const L = user.preferredLanguage;
  const t = getT(L, "results");
  const tc = getT(L, "common");
  const [kids, results] = await Promise.all([myChildren(user), myResults(user)]);
  const published = results.filter((r) => r.publishedAt);
  return (
    <MobileShell user={user}>
      <SubHeader title={t("title")} />
      <ScreenBody>
        {published.length === 0 && <Empty icon={<IconAward className="h-8 w-8" />}>{t("empty")}</Empty>}
        {kids.map((k) => {
          const mine = published.filter((r) => r.studentId === k.id);
          if (!mine.length) return null;
          return (
            <section key={k.id}>
              <SectionTitle>
                {k.name} · {tc("classLabel", { name: k.className })}
              </SectionTitle>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {mine.map((r) => (
                  <Card key={r.examId} className="flex flex-col">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-head text-lg font-bold text-primary-dark">{r.examName}</h3>
                        <p className="text-xs text-muted">
                          {r.yearName}
                          {r.publishedAt && ` · ${t("published", { date: formatDate(r.publishedAt, L, { day: "numeric", month: "short", year: "numeric" }) })}`}
                        </p>
                      </div>
                      {r.source === "marks" && r.passed !== null && <Pill tone={r.passed ? "success" : "warn"}>{r.passed ? t("passed") : t("failed")}</Pill>}
                    </div>
                    {r.source === "marks" && (
                      <dl className="mt-4 grid grid-cols-3 divide-x divide-line rounded-xl bg-tint py-3 text-center">
                        <div>
                          <dt className="text-[11px] text-muted">{t("percentage")}</dt>
                          <dd className="text-xl font-bold text-primary tabular-nums">{r.percentage !== null ? `${Number(r.percentage).toFixed(1)}%` : "—"}</dd>
                        </div>
                        <div>
                          <dt className="text-[11px] text-muted">{t("grade")}</dt>
                          <dd className="text-xl font-bold">{r.grade ?? "—"}</dd>
                        </div>
                        <div>
                          <dt className="text-[11px] text-muted">{t("rank")}</dt>
                          <dd className="text-xl font-bold tabular-nums">{r.rank ?? "—"}</dd>
                        </div>
                      </dl>
                    )}
                    {r.hasFile && (
                      <a
                        href={`/files/result/${r.examId}/${r.studentId}`}
                        target="_blank"
                        rel="noopener"
                        className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-btn)] bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-dark"
                      >
                        <IconDownload className="h-4 w-4" /> {t("reportCard")}
                      </a>
                    )}
                  </Card>
                ))}
              </div>
            </section>
          );
        })}
      </ScreenBody>
    </MobileShell>
  );
}
