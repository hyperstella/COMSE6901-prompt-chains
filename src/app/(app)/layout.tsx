import Link from "next/link";
import Logo from "@/components/Logo";
import ThemeToggle from "@/components/ThemeToggle";
import { requireSuperadmin } from "@/lib/auth";
import { ADMIN_URL, TREENDR_URL } from "@/lib/links";

/** Every page under here is behind Google sign-in and profiles.is_superadmin. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireSuperadmin();

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-line bg-bg/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-1.5" aria-label="Treendr Chains home">
            <Logo className="h-7 w-7" />
            <span className="wordmark text-xl text-accent">Treendr</span>
            <span className="pill pill-accent ml-1">Chains</span>
          </Link>
          <nav className="ml-2 hidden items-center gap-1 text-sm sm:flex" aria-label="Sections">
            <Link href="/" className="rounded-full px-3 py-1.5 text-ink-2 hover:bg-surface-2 hover:text-ink">
              All chains
            </Link>
            <Link href="/compare" className="rounded-full px-3 py-1.5 text-ink-2 hover:bg-surface-2 hover:text-ink">
              Compare
            </Link>
          </nav>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <ThemeToggle />
            <span className="muted hidden max-w-44 truncate text-xs lg:inline">{profile.email}</span>
            <form action="/auth/signout" method="post">
              <button className="btn btn-quiet btn-sm">Sign out</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">{children}</main>
      <footer className="mt-16 border-t border-line px-4 py-6 text-center text-sm text-ink-2">
        <a href={TREENDR_URL} className="underline decoration-line underline-offset-4 hover:text-ink">
          Treendr
        </a>{" "}
        ·{" "}
        <a href={ADMIN_URL} className="underline decoration-line underline-offset-4 hover:text-ink">
          Admin panel
        </a>{" "}
        · the same database, three apps.
      </footer>
    </>
  );
}
