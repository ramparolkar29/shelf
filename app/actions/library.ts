"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type LibraryState = { error?: string };

const UUID_RE = /^[0-9a-f-]{36}$/i;

/** Null when Supabase or the session is missing, so callers can answer calmly. */
async function clientAndUser() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;
    return { supabase, userId: user.id };
  } catch {
    return null;
  }
}

export async function createWorkspace(
  _prev: LibraryState,
  formData: FormData,
): Promise<LibraryState> {
  const name = String(formData.get("name") ?? "").trim().replace(/\s+/g, " ");
  if (name.length < 1) return { error: "Give the workspace a name." };
  if (name.length > 80) return { error: "Keep the name under 80 characters." };

  const session = await clientAndUser();
  if (!session) return { error: "Please log in again." };

  const { data, error } = await session.supabase
    .from("shelf_workspaces")
    .insert({ user_id: session.userId, name })
    .select("id")
    .single();

  if (error || !data) {
    console.error("[library] workspace create failed", error?.message);
    return { error: "Could not create that workspace. Try again." };
  }

  revalidatePath("/app");
  redirect(`/app/${String(data.id)}`);
}

export async function deleteWorkspace(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!UUID_RE.test(id)) return;

  const session = await clientAndUser();
  if (!session) return;

  const { error } = await session.supabase
    .from("shelf_workspaces")
    .delete()
    .eq("id", id)
    .eq("user_id", session.userId);
  if (error) console.error("[library] workspace delete failed", error.message);

  revalidatePath("/app");
}

export async function removeDocument(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const workspaceId = String(formData.get("workspaceId") ?? "");
  if (!UUID_RE.test(id)) return;

  const session = await clientAndUser();
  if (!session) return;

  // shelf_chunks and its embeddings go with it through ON DELETE CASCADE.
  const { error } = await session.supabase
    .from("shelf_documents")
    .delete()
    .eq("id", id)
    .eq("user_id", session.userId);
  if (error) console.error("[library] document delete failed", error.message);

  if (UUID_RE.test(workspaceId)) revalidatePath(`/app/${workspaceId}`);
  revalidatePath("/app");
}
