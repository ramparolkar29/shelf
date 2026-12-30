"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export type AuthState = { error?: string; sent?: boolean };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Only same-site absolute paths, so `?next=//evil.test` cannot be followed. */
export function safeNext(value: unknown, fallback = "/app"): string {
  const next = typeof value === "string" ? value : "";
  return next.startsWith("/") && !next.startsWith("//") ? next : fallback;
}

function friendly(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("rate limit") || m.includes("too many"))
    return "Too many codes sent. Wait a minute and try again.";
  if (m.includes("invalid") || m.includes("unauthorized"))
    return "That address was rejected by the auth service. Check it and try again.";
  if (m.includes("fetch") || m.includes("network"))
    return "Could not reach the auth service. Check your connection and try again.";
  return "Something went wrong sending the code. Try again.";
}

async function origin(): Promise<string> {
  const host = (await headers()).get("host") ?? "localhost:3000";
  return host.startsWith("localhost") || host.startsWith("127.")
    ? `http://${host}`
    : `https://${host}`;
}

export async function sendSignInCode(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  if (!isSupabaseConfigured()) {
    return { error: "Sign-in is not set up yet. Add your Supabase keys to .env.local first." };
  }

  const email = String(formData.get("email") ?? "").trim();
  if (!EMAIL_RE.test(email)) return { error: "Enter a valid email address." };

  const next = safeNext(formData.get("next"));

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email: email.toLowerCase(),
      options: {
        shouldCreateUser: true,
        emailRedirectTo: `${await origin()}/auth/callback?next=${encodeURIComponent(next)}`,
      },
    });
    if (error) return { error: friendly(error.message) };
  } catch (error) {
    console.error("[auth] otp send failed", error instanceof Error ? error.message : error);
    return { error: "Could not reach the auth service. Check your connection and try again." };
  }

  return { sent: true };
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
