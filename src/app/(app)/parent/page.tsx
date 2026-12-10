import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { getParentHome } from "@/lib/parent";
import { formatTime, getT } from "@/lib/i18n";
import { env } from "@/lib/env";
import { MobileShell, ScreenHeader } from "@/components/shell/mobile-shell";
import { Avatar } from "@/components/ui/avatar";
import { Card, SectionTitle } from "@/components/ui/card";
import { asHouse, HousePill } from "@/components/ui/house";
import { IconBell, IconCheck } from "@/components/ui/icons";
import { ScreenSkeleton } from "@/components/ui/skeleton";
import { cn } from "@/components/ui/cn";
import { EnablePushCard } from "@/components/profile/push";

export const metadata: Metadata = { title: "Parent" };

export default function ParentHomePage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <ParentHome />
    </Suspense>
  );
}

async function ParentHome() {
  const user = await requireUser(["parent"]);
  const data = await getParentHome(user);
  const L = user.preferredLanguage;
  const t = getT(L, "parent");
  const tc = getT(L, "common");

  return (
    <MobileShell user={user}>
      <ScreenHeader>
        <p className="text-sm text-white/80">{t("greeting")}</p>
        <h1 className="text-2xl font-bold">{user.name}</h1>
        <p className="mt-0.5 text-sm text-white/80">{t("childrenCount", { count: data.children.length })}</p>
      </ScreenHeader>

      <div className="-mt-12 space-y-3 px-4">
        {data.children.map((c) => {
          const house = asHouse(c.house);
          const s = c.today?.status;
          const tone =
            s === "present" ? "bg-success-soft text-success" : s === "absent" ? "bg-danger-soft text-danger" : s ? "bg-warn-soft text-[#8a6a00]" : "bg-[#eef1f6] text-muted";
          const label = !c.today
            ? t("notMarked")
            : s === "present"
              ? t("presentToday", { time: formatTime(c.today.at, L) })
              : s === "absent"
                ? t("absentToday", { time: formatTime(c.today.at, L) })
                : s === "late"
                  ? t("lateToday", { time: formatTime(c.today.at, L) })
                  : t("leaveToday");
          return (
            <Card key={c.id}>
              <div className="flex items-center gap-3">
                <Avatar name={c.name} house={house} size={46} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base font-semibold">{c.name}</p>
                  <p className="text-xs text-muted">
                    {tc("classLabel", { name: c.className })} · {tc("rollNo", { roll: c.rollNo })}
                  </p>
                  {house && <HousePill color={house} label={tc(`houses.${house}`)} className="mt-1" />}
                </div>
                {c.yearPct !== null && (
                  <div className="text-right">
                    <p className="text-xl font-bold text-primary">{c.yearPct}%</p>
                    <p className="text-[11px] text-muted">{t("thisYear")}</p>
                  </div>
                )}
              </div>
              <p className={cn("mt-3 flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium", tone)}>
                {s === "present" && <IconCheck className="h-4 w-4" />}
                {label}
              </p>
            </Card>
          );
        })}

        <EnablePushCard
          vapidPublicKey={env.VAPID_PUBLIC_KEY}
          labels={{ title: t("enablePushTitle"), body: t("enablePushBody"), button: t("enablePushButton") }}
        />

        <SectionTitle
          action={
            <Link href="/parent/notifications" className="text-sm font-medium text-accent">
              {t("seeAll")}
            </Link>
          }
        >
          {t("todayAtSchool")}
        </SectionTitle>
        <Card className="divide-y divide-line p-0">
          {data.recent.length === 0 && <p className="p-4 text-sm text-muted">{t("noAlerts")}</p>}
          {data.recent.map((n) => (
            <div key={n.id} className="flex gap-3 px-4 py-3">
              <IconBell className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
              <div className="min-w-0">
                <p className="text-sm font-semibold">{n.title}</p>
                <p className="text-xs text-muted">{n.body}</p>
              </div>
            </div>
          ))}
        </Card>
      </div>
    </MobileShell>
  );
}
