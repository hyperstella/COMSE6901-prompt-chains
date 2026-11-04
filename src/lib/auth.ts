import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient, createServiceClient } from "@/lib/supabase/server";

export type AdminProfile = { is_superadmin: boolean; email: string | null; first_name: string | null };

type Who =
  | { reason: "signed_out"; user: null; profile: null; db: null }
  | { reason: "not_admin"; user: User; profile: AdminProfile | null; db: null }
  | { reason: null; user: User; profile: AdminProfile; db: SupabaseClient };

/**
 * Who is asking: the signed-in user's profiles.is_superadmin flag, read with
 * their own session (so RLS applies), and only for a superadmin a service-role
 * client for the reads and writes. Cached per request.
 */
export const getSuperadmin = cache(async (): Promise<Who> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { reason: "signed_out", user: null, profile: null, db: null };

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_superadmin, email, first_name")
    .eq("id", user.id)
    .maybeSingle<AdminProfile>();

  if (profile?.is_superadmin !== true) return { reason: "not_admin", user, profile: profile ?? null, db: null };
  return { reason: null, user, profile, db: createServiceClient() };
});

/**
 * For pages and server actions: sends anyone who isn't a superadmin away.
 * The proxy does the same on every request; this is the second check, because
 * server actions can be called directly.
 */
export const requireSuperadmin = cache(async () => {
  const who = await getSuperadmin();
  if (who.reason === "signed_out") redirect("/login");
  if (who.reason === "not_admin") redirect("/unauthorized");
  return { user: who.user, profile: who.profile, db: who.db };
});
