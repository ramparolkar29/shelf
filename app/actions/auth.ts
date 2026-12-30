"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/env";
import { safeNext } from "@/lib/url";
import { createClient } from "@/lib/supabase/server";

export type AuthState = { error?: string };

async function origin(): Promise<string> {
  const host = (await headers()).get("host") ?? "localhost:3000";
  return host.startsWith("localhost") || host.startsWith("127.")
    ? `http://${host}`
    : `https://${host}`;
}

/**
 * Real accounts through Google OAuth, or a throwaway guest session.
 * Failures fail closed: the user sees a calm line, the server log keeps
 * the precise reason. redirect() stays outside try/catch on purpose —
 * it works by throwing, and must never be swallowed.
 */
export async function signInWithGoogle(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  if (!isSupabaseConfigured()) {
    return { error: "Sign-in is not set up yet. Add your Supabase keys to .env.local first." };
  }

  const next = safeNext(formData.get("next"));
  let authorizeUrl: string | null = null;

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${await origin()}/auth/callback?next=${encodeURIComponent(next)}`,
      },
    });
    if (error) {
      console.error("[auth] google sign-in failed", error.message);
      return { error: "Google sign-in isn't available right now. Try again in a moment." };
    }
    authorizeUrl = data.url;
  } catch (error) {
    console.error("[auth] google sign-in failed", error instanceof Error ? error.message : error);
    return { error: "Could not reach the auth service. Check your connection and try again." };
  }

  if (!authorizeUrl) {
    return { error: "Google sign-in isn't available right now. Try again in a moment." };
  }
  redirect(authorizeUrl);
}

export async function signInAsGuest(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  if (!isSupabaseConfigured()) {
    return { error: "Sign-in is not set up yet. Add your Supabase keys to .env.local first." };
  }

  const next = safeNext(formData.get("next"));

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signInAnonymously();
    if (error) {
      console.error("[auth] guest sign-in failed", error.message);
      return { error: "Guest access isn't available right now. Continue with Google instead." };
    }
  } catch (error) {
    console.error("[auth] guest sign-in failed", error instanceof Error ? error.message : error);
    return { error: "Could not reach the auth service. Check your connection and try again." };
  }

  redirect(next);
}

export async function signOut() {
  if (isSupabaseConfigured()) {
    try {
      const supabase = await createClient();
      await supabase.auth.signOut();
    } catch {
      // Stale cookies are cleared by proxy on the next request.
    }
  }
  redirect("/");
}
