import { Suspense, type ReactNode } from "react";
import { OfficeNav } from "@/components/office/office-nav";

/** Office area (English only, D-012): School Blue sidebar, content on the tinted page. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="office min-h-dvh lg:flex">
      <Suspense fallback={<NavPlaceholder />}>
        <OfficeNav />
      </Suspense>
      <main className="min-w-0 flex-1 px-4 py-5 md:px-8 md:py-7">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}

function NavPlaceholder() {
  return (
    <>
      <div className="sb-header sticky top-0 hidden h-dvh w-64 shrink-0 border-b-0 lg:block" />
      <div className="sb-header h-16 lg:hidden" />
    </>
  );
}
