import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { getMyNotifications } from "@/lib/parent";
import { formatDate, formatTime, getT } from "@/lib/i18n";
import { markAllReadAction } from "@/app/actions/profile";
import { MobileShell, SubHeader } from "@/components/shell/mobile-shell";
import { Card } from "@/components/ui/card";
import { IconBell } from "@/components/ui/icons";
import { ScreenSkeleton } from "@/components/ui/skeleton";
import { cn } from "@/components/ui/cn";

export const metadata: Metadata = { title: "Alerts" };

export default function NotificationsPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const user = await requireUser(["parent"]);
  const list = await getMyNotifications(user);
  const L = user.preferredLanguage;
  const t = getT(L, "notifications");
  if (list.some((n) => !n.readAt)) await markAllReadAction();
  return (
    <MobileShell user={user}>
      <SubHeader title={t("title")} back={{ href: "/parent", label: getT(L, "common")("back") }} />
      <div className="p-4">
        <Card className="divide-y divide-line p-0">
          {list.length === 0 && <p className="p-4 text-sm text-muted">{t("empty")}</p>}
          {list.map((n) => (
            <div key={n.id} className={cn("flex gap-3 px-4 py-3", !n.readAt && "bg-soft/60")}>
              <IconBell className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{n.title}</p>
                <p className="text-xs text-muted">{n.body}</p>
                <p className="mt-1 text-[11px] text-muted">
                  {formatDate(n.createdAt, L)} · {formatTime(n.createdAt, L)}
                </p>
              </div>
            </div>
          ))}
        </Card>
      </div>
    </MobileShell>
  );
}
