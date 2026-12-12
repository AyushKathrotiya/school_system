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
import { IconChevronRight, IconLogout, IconMessage, IconPhone } from "@/components/ui/icons";
import { myChildren } from "@/lib/parent";
import { navFor } from "@/components/shell/nav";
import { NAV_ICONS } from "@/components/shell/nav-icons";
import { IconChip } from "@/components/ui/bits";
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
  const kids = isParent ? await myChildren(user) : [];
  const tt = getT(L, "tabs");
  const tk = getT(L, "contact");
  const more = navFor(isParent ? "parent" : "teacher").filter((i) => !i.tab);

  return (
    <MobileShell user={user}>
      <SubHeader title={t("title")} />
      <div className="grid grid-cols-1 gap-x-6 p-4 md:px-6 lg:grid-cols-2">
        <div>
          <Card className="flex items-center gap-3">
            <Avatar name={user.name} size={52} />
            <div>
              <p className="text-base font-semibold">{user.name}</p>
              <p className="text-sm text-muted">
                {[user.title, user.phone].filter(Boolean).join(" · ")}
              </p>
            </div>
          </Card>

          {isParent && (
            <>
              <SectionTitle>{tk("title")}</SectionTitle>
              <Card className="divide-y divide-line p-0">
                {kids.map((k) => (
                  <div key={k.id} className="flex items-center gap-3 px-4 py-3">
                    <Avatar
                      name={k.classTeacher?.name ?? "?"}
                      size={40}
                      className="bg-primary-dark"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">
                        {k.classTeacher?.name ?? tk("none")}
                      </p>
                      <p className="truncate text-xs text-muted">
                        {tk("forChild", { child: k.firstName, className: k.className })}
                      </p>
                    </div>
                    {k.classTeacher?.phone && (
                      <span className="flex gap-1.5">
                        <a
                          href={`https://wa.me/91${k.classTeacher.phone}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${tc("whatsapp")} ${k.classTeacher.name}`}
                          className="grid h-10 w-10 place-items-center rounded-xl bg-success-soft text-success"
                        >
                          <IconMessage className="h-5 w-5" />
                        </a>
                        <a
                          href={`tel:+91${k.classTeacher.phone}`}
                          aria-label={`${tc("call")} ${k.classTeacher.name}`}
                          className="grid h-10 w-10 place-items-center rounded-xl bg-soft text-primary"
                        >
                          <IconPhone className="h-5 w-5" />
                        </a>
                      </span>
                    )}
                  </div>
                ))}
                <a
                  href="tel:+912228110819"
                  className="flex items-center gap-3 px-4 py-3 hover:bg-tint"
                >
                  <IconChip className="h-10 w-10">
                    <IconPhone className="h-5 w-5" />
                  </IconChip>
                  <span className="flex-1">
                    <span className="block text-sm font-semibold">{tk("office")}</span>
                    <span className="block text-xs text-muted">022 2811 0819</span>
                  </span>
                </a>
              </Card>
            </>
          )}

          <SectionTitle>{tt("more")}</SectionTitle>
          <Card className="divide-y divide-line p-0">
            {more.map((m) => {
              const Icon = NAV_ICONS[m.key];
              return (
                <Link
                  key={m.key}
                  href={m.href}
                  className="flex items-center gap-3 px-4 py-3 text-sm font-medium hover:bg-tint"
                >
                  <IconChip className="h-9 w-9">
                    <Icon className="h-5 w-5" />
                  </IconChip>
                  <span className="flex-1">{tt(m.key)}</span>
                  <IconChevronRight className="h-4 w-4 text-muted" />
                </Link>
              );
            })}
          </Card>
        </div>
        <div>
          <SectionTitle>{t("language")}</SectionTitle>
          <Card>
            <LanguagePicker
              current={L}
              labels={{ en: tc("languages.en"), hi: tc("languages.hi"), gu: tc("languages.gu") }}
            />
            <p className="mt-2 text-xs text-muted">{t("languageHint")}</p>
          </Card>

          <SectionTitle>{t("notifications")}</SectionTitle>
          <Card className="divide-y divide-line py-1">
            <PushRow
              vapidPublicKey={env.VAPID_PUBLIC_KEY}
              labels={{
                title: t("pushOnThisPhone"),
                on: t("pushEnabled"),
                off: t("pushDisabled"),
                turnOn: t("pushTurnOn"),
                unsupported: t("pushUnsupported"),
                denied: t("pushDenied"),
              }}
            />
            {isParent && prefs && (
              <>
                <PrefToggle
                  name="notifyAttendance"
                  label={t("notifyAttendance")}
                  initial={prefs.a}
                />
                <PrefToggle name="notifyHomework" label={t("notifyHomework")} initial={prefs.h} />
                <PrefToggle name="notifyNotices" label={t("notifyNotices")} initial={prefs.n} />
              </>
            )}
          </Card>

          <Card className="mt-5 divide-y divide-line p-0">
            <Link
              href="/change-password"
              className="flex items-center justify-between px-4 py-3.5 text-sm font-medium"
            >
              {t("changePassword")} <IconChevronRight className="h-4 w-4 text-muted" />
            </Link>
            <form action={logoutAction}>
              <button
                type="submit"
                className="flex w-full items-center gap-2 px-4 py-3.5 text-left text-sm font-medium text-danger"
              >
                <IconLogout className="h-5 w-5" /> {tc("logout")}
              </button>
            </form>
          </Card>
        </div>
      </div>
    </MobileShell>
  );
}
