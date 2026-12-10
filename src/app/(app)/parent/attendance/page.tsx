import { Suspense } from "react";
import { ComingSoon } from "@/components/shell/coming-soon";
import { ScreenSkeleton } from "@/components/ui/skeleton";

// Monthly attendance calendar (PAR-03) is the next parent feature; placeholder for now.
export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <ComingSoon roles={["parent"]} titleKey="attendance" />
    </Suspense>
  );
}
