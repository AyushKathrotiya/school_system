import { Suspense } from "react";
import { ScreenSkeleton } from "@/components/ui/skeleton";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-md px-5 pt-10">
          <ScreenSkeleton />
        </div>
      }
    >
      {children}
    </Suspense>
  );
}
