import { cache } from "react";
import { authClient } from "@/lib/supabase/server";

/**
 * True only for accounts listed in app_admins. Engine versions, job state, storage and other
 * operating detail are for the people who run Viridia: gate them with this on the server so they
 * never reach a visitor's browser. Any failure counts as "not an admin". Cached per request.
 */
export const isAdmin = cache(async (): Promise<boolean> => {
  try {
    const sb = await authClient();
    const { data: claims } = await sb.auth.getClaims();
    if (!claims?.claims?.sub) return false; // signed out: skip the database call
    const { data, error } = await sb.rpc("is_app_admin");
    return !error && data === true;
  } catch { return false; }
});
