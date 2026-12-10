import Link from "next/link";
import { SchoolLogo } from "@/components/ui/school-badge";

// Temporary landing page. The official school website (module 17) replaces this.
export default function Home() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-gradient-to-br from-primary to-primary-dark px-6 text-center text-white">
      <div className="rounded-[28px] bg-white px-6 py-4 shadow-lg">
        <SchoolLogo width={220} />
      </div>
      <p className="mt-5 text-xs font-medium uppercase tracking-widest text-white/70">Sai Kiran Charitable Trust&apos;s</p>
      <h1 className="mt-1 text-3xl font-bold">Pravinkumar G. Vora School</h1>
      <p className="mt-1 text-white/80">Mira Road (E), Thane – 401 107</p>
      <Link href="/login" className="mt-8 rounded-[14px] bg-gold px-7 py-3 font-semibold text-primary-dark">
        Parent &amp; Staff Login
      </Link>
      <p className="mt-10 text-xs text-white/60">Official website coming soon.</p>
    </main>
  );
}
