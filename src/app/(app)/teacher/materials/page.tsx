import { Suspense } from "react";
import { ComingSoon } from "@/components/shell/coming-soon";
import { ScreenSkeleton } from "@/components/ui/skeleton";

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <ComingSoon roles={["teacher"]} titleKey="materials" />
    </Suspense>
  );
}
