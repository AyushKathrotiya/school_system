import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/session";
import { getT } from "@/lib/i18n";
import { AuthCard, AuthFrame } from "@/components/shell/auth-frame";
import { ChangePasswordForm } from "./form";

export const metadata: Metadata = { title: "Change password" };

export default async function ChangePasswordPage() {
  const user = await requireUser(undefined, { allowTempPassword: true });
  const t = getT(user.preferredLanguage, "changePassword");
  const forced = user.mustChangePassword;
  return (
    <AuthFrame locale={user.preferredLanguage}>
      <AuthCard title={forced ? t("title") : t("titleVoluntary")} subtitle={forced ? t("subtitle") : undefined}>
        <ChangePasswordForm
          labels={{
            current: t("current"),
            new: t("new"),
            confirm: t("confirm"),
            rules: t("rules"),
            submit: t("submit"),
          }}
        />
      </AuthCard>
    </AuthFrame>
  );
}
