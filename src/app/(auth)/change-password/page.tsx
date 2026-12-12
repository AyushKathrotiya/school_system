import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/session";
import { getT } from "@/lib/i18n";
import { SchoolBadge } from "@/components/ui/school-badge";
import { ChangePasswordForm } from "./form";

export const metadata: Metadata = { title: "Change password" };

export default async function ChangePasswordPage() {
  const user = await requireUser(undefined, { allowTempPassword: true });
  const t = getT(user.preferredLanguage, "changePassword");
  const forced = user.mustChangePassword;
  return (
    <div lang={user.preferredLanguage}>
      <div className="flex flex-col items-center text-center">
        <SchoolBadge size={56} />
        <h1 className="mt-4 font-head text-2xl font-bold text-primary-dark">
          {forced ? t("title") : t("titleVoluntary")}
        </h1>
        {forced && <p className="mt-1 text-sm text-muted">{t("subtitle")}</p>}
      </div>
      <div className="mt-6 rounded-[var(--radius-card)] bg-white p-5 shadow-[var(--shadow-card)]">
        <ChangePasswordForm
          labels={{
            current: t("current"),
            new: t("new"),
            confirm: t("confirm"),
            rules: t("rules"),
            submit: t("submit"),
          }}
        />
      </div>
    </div>
  );
}
