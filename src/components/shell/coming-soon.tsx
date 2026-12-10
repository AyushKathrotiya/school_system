import { requireUser } from "@/lib/auth/session";
import type { Role } from "@/db/schema";
import { getT } from "@/lib/i18n";
import { MobileShell, SubHeader } from "./mobile-shell";

/** Placeholder for tabs whose module is not built yet (materials, notices, …). */
export async function ComingSoon({ roles, titleKey }: { roles: Role[]; titleKey: "materials" | "notices" | "attendance" }) {
  const user = await requireUser(roles);
  const tabs = getT(user.preferredLanguage, "tabs");
  const c = getT(user.preferredLanguage, "common");
  return (
    <MobileShell user={user}>
      <SubHeader title={tabs(titleKey)} />
      <div className="m-4 rounded-[var(--radius-card)] bg-white p-6 text-center shadow-[var(--shadow-card)]">
        <p className="text-base font-semibold text-primary">{c("comingSoon")}</p>
        <p className="mt-1 text-sm text-muted">{c("comingSoonBody")}</p>
      </div>
    </MobileShell>
  );
}
