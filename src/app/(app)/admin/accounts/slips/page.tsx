import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { listClasses } from "@/lib/services/classes";
import { env } from "@/lib/env";
import { LoginSlips } from "@/components/office/login-slips";
import { OfficePage } from "@/components/office/office-page";

export const metadata = { title: "Login slips" };
type SP = Promise<{ userId?: string }>;

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <OfficePage>
      <Slips searchParams={searchParams} />
    </OfficePage>
  );
}

async function Slips({ searchParams }: { searchParams: SP }) {
  const me = await requireUser(["admin", "principal"]);
  const { userId } = await searchParams;
  const classes = await listClasses(me);
  return (
    <>
      <p className="no-print"><Link href="/admin/accounts">← Accounts</Link></p>
      <h1 className="no-print">Login slips</h1>
      <p className="no-print muted mb-3">
        Parents who have never logged in get a new temporary password on their slip (an older slip for them stops working).
        Parents already using the app are listed without a password. Brothers and sisters share one slip.
      </p>
      <LoginSlips classes={classes.map((c) => ({ id: c.id, name: c.name }))} userId={/^[0-9a-f-]{36}$/.test(userId ?? "") ? userId : undefined} appUrl={env.APP_URL} />
    </>
  );
}
