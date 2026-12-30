"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { localMode } from "@/lib/config";
import { createClient } from "@/lib/supabase/server";

const LoginInput = z.object({
  email: z.email("Enter your email"),
  password: z.string().min(1, "Enter your password"),
});

export type LoginState = { error: string | null; email: string };

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  if (localMode()) redirect("/scout");
  const email = String(formData.get("email") ?? "");
  const parsed = LoginInput.safeParse({ email, password: formData.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input", email };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  // Same message for wrong email or password: don't reveal which one.
  if (error) return { error: "Wrong email or password.", email };

  redirect("/scout");
}

export async function logoutAction() {
  if (!localMode()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect("/login");
}
