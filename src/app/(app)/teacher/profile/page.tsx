import type { Metadata } from "next";
import { Suspense } from "react";
import { ProfileScreen } from "@/components/profile/profile-screen";
import { ScreenSkeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Profile" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <ProfileScreen roles={["teacher"]} />
    </Suspense>
  );
}
