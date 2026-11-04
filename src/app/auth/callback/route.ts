import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { RELAY_COOKIE } from "@/lib/auth-relay";
import { NEXT_COOKIE, safeNextPath } from "@/lib/next-path";

/**
 * Where the signed-in user's Google ID token arrives. Two ways in:
 *
 * - `credential`: Google Identity Services (redirect mode) on this origin
 *   (localhost, or a registered origin).
 * - `relay_credential` + `relay_state`: a sign-in that started on one of our
 *   Vercel URLs, relayed by Treendr's production site. See lib/auth-relay.ts.
 *
 * The token is exchanged for a Supabase session with signInWithIdToken, which
 * only needs the Google Client ID (no secret).
 */
export async function POST(request: NextRequest) {
  const form = await request.formData();
  const field = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value : "";
  };
  const fail = (reason: string) =>
    NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(reason)}`, request.nextUrl.origin), 303);

  // The relay arriving. Only accept the sign-in this browser started.
  if (field("relay_credential")) {
    const [state, nonce] = (request.cookies.get(RELAY_COOKIE)?.value ?? "").split(".");
    if (!state || !nonce || state !== field("relay_state")) {
      return fail("That sign-in link expired. Please try again.");
    }
    return signIn(request, field("relay_credential"), nonce, fail);
  }

  const credential = field("credential");
  if (!credential) return fail("Google did not return a credential.");
  // Double-submit CSRF check recommended by Google.
  const cookieCsrf = request.cookies.get("g_csrf_token")?.value;
  if (cookieCsrf && cookieCsrf !== field("g_csrf_token")) {
    return fail("Failed CSRF check. Please try again.");
  }
  return signIn(request, credential, undefined, fail);
}

async function signIn(
  request: NextRequest,
  token: string,
  nonce: string | undefined,
  fail: (reason: string) => NextResponse,
) {
  // Build the redirect first so the session cookies land on it.
  const next = safeNextPath(request.cookies.get(NEXT_COOKIE)?.value) ?? "/";
  const response = NextResponse.redirect(new URL(next, request.url), 303);
  response.cookies.delete(NEXT_COOKIE);
  response.cookies.delete(RELAY_COOKIE);

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  const { data, error } = await supabase.auth.signInWithIdToken({ provider: "google", token, nonce });
  if (error || !data.user) return fail(error?.message ?? "Sign-in failed.");
  return response;
}

// Visiting the callback directly (GET) just bounces to the login page.
export function GET(request: NextRequest) {
  return NextResponse.redirect(new URL("/login", request.url));
}
