import Link from "next/link";
import { eq } from "drizzle-orm";
import { logoutAction } from "@/app/actions/auth";
import { users, type Role } from "@/db/schema";
import { requireUser } from "@/lib/auth/session";
import { withUser } from "@/lib/db";
import { env } from "@/lib/env";
import { getT } from "@/lib/i18n";
import { MobileShell, SubHeader } from "@/components/shell/mobile-shell";
import { Avatar } from "@/components/ui/avatar";
import { Card, SectionTitle } from "@/components/ui/card";
import { IconChevronRight, IconLogout } from "@/components/ui/icons";
import { PushRow } from "./push";
import { LanguagePicker, PrefToggle } from "./settings-controls";

export async function ProfileScreen({ roles }: { roles: Role[] }) {
  const user = await requireUser(roles);
  const [prefs] = await withUser(user, (tx) =>
    tx
      .select({ a: users.notifyAttendance, h: users.notifyHomework, n: users.notifyNotices })
      .from(users)
      .where(eq(users.id, user.id)),
  );
  const L = user.preferredLanguage;
  const t = getT(L, "profile");
  const tc = getT(L, "common");
  const isParent = user.role === "parent";

  return (
    <MobileShell user={user}>
      <SubHeader title={t("title")} />
      <div className="p-4">
        <Card className="flex items-center gap-3">
          <Avatar name={user.name} size={52} />
          <div>
            <p className="text-base font-semibold">{user.name}</p>
            <p className="text-sm text-muted">{[user.title, user.phone].filter(Boolean).join(" · ")}</p>
          </div>
        </Card>

        <SectionTitle>{t("language")}</SectionTitle>
        <Card>
          <LanguagePicker current={L} labels={{ en: tc("languages.en"), hi: tc("languages.hi"), gu: tc("languages.gu") }} />
          <p className="mt-2 text-xs text-muted">{t("languageHint")}</p>
        </Card>

        <SectionTitle>{t("notifications")}</SectionTitle>
        <Card className="divide-y divide-line py-1">
          <PushRow
            vapidPublicKey={env.VAPID_PUBLIC_KEY}
            labels={{ title: t("pushOnThisPhone"), on: t("pushEnabled"), off: t("pushDisabled"), turnOn: t("pushTurnOn"), unsupported: t("pushUnsupported"), denied: t("pushDenied") }}
          />
          {isParent && prefs && (
            <>
              <PrefToggle name="notifyAttendance" label={t("notifyAttendance")} initial={prefs.a} />
              <PrefToggle name="notifyHomework" label={t("notifyHomework")} initial={prefs.h} />
              <PrefToggle name="notifyNotices" label={t("notifyNotices")} initial={prefs.n} />
            </>
          )}
        </Card>

        <Card className="mt-5 divide-y divide-line p-0">
          <Link href="/change-password" className="flex items-center justify-between px-4 py-3.5 text-sm font-medium">
            {t("changePassword")} <IconChevronRight className="h-4 w-4 text-muted" />
          </Link>
          <form action={logoutAction}>
            <button type="submit" className="flex w-full items-center gap-2 px-4 py-3.5 text-left text-sm font-medium text-danger">
              <IconLogout className="h-5 w-5" /> {tc("logout")}
            </button>
          </form>
        </Card>
      </div>
    </MobileShell>
  );
}
