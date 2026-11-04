import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Not authorized" };

export default async function Unauthorized() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <main className="grid flex-1 place-items-center p-6">
      <div className="card w-full max-w-sm p-8 text-center">
        <p className="eyebrow">403</p>
        <h1 className="display mt-2 text-4xl">Admins only</h1>
        <p className="muted mt-3 text-sm leading-relaxed">
          {user?.email ? (
            <>
              <span className="mono">{user.email}</span> is signed in, but only Treendr admins can open the prompt chains.
            </>
          ) : (
            "Only Treendr admins can open the prompt chains."
          )}
        </p>
        <form action="/auth/signout" method="post">
          <button className="btn btn-quiet mt-6 w-full">Sign out</button>
        </form>
      </div>
    </main>
  );
}
