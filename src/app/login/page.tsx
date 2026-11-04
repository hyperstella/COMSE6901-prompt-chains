import { headers } from "next/headers";
import GoogleSignInButton, { GoogleRelayButton } from "@/components/GoogleSignInButton";
import Logo from "@/components/Logo";
import { needsRelay } from "@/lib/auth-relay";
import { safeNextPath } from "@/lib/next-path";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error, next } = await searchParams;
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  const nextPath = typeof next === "string" ? safeNextPath(next) : null;
  // This app's Vercel URLs aren't registered with Google; they sign in through Treendr.
  const host = (await headers()).get("host");
  const relay = Boolean(host) && needsRelay(`https://${host}`);

  return (
    <main className="grid flex-1 place-items-center p-6">
      <div className="card w-full max-w-sm p-8 text-center">
        <Logo className="mx-auto h-14 w-14" />
        <p className="eyebrow mt-5">Treendr · admins only</p>
        <h1 className="display mt-2 text-5xl">Prompt chains</h1>
        <p className="muted mt-3 text-sm leading-relaxed">
          The recipes the AI follows to write every tree&apos;s dating profile. Sign in with Google to open them.
        </p>
        <div className="mt-7">
          {clientId && relay ? (
            <GoogleRelayButton next={nextPath} />
          ) : clientId ? (
            <GoogleSignInButton clientId={clientId} next={nextPath} />
          ) : (
            <p className="text-sm text-warn">NEXT_PUBLIC_GOOGLE_CLIENT_ID is not set.</p>
          )}
        </div>
        {typeof error === "string" && (
          <p role="alert" className="mt-6 text-sm text-warn">
            {error}
          </p>
        )}
      </div>
    </main>
  );
}
