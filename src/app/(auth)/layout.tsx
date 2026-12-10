import { Suspense } from "react";
import { ScreenSkeleton } from "@/components/ui/skeleton";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-8 pt-10">
      <Suspense fallback={<ScreenSkeleton />}>{children}</Suspense>
    </main>
  );
}
