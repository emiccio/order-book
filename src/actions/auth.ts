"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/data/supabase/server";
import {
  requestPasswordResetSchema,
  signInSchema,
  signUpSchema,
  updatePasswordSchema,
} from "@/domain/validations";

export type ActionResult = { error: string } | { error?: undefined };

/**
 * Origen de los links que van en los mails de Supabase (confirmación,
 * recuperar contraseña). Nunca sale de los headers del request: el header
 * Host/Origin lo controla quien manda el request, y con eso se podría pedir
 * un reset para la mail de otra usuaria con un link que apunte a un dominio
 * del atacante.
 *
 * 1. `NEXT_PUBLIC_SITE_URL`: la URL fija (Production).
 * 2. `VERCEL_URL`: la URL propia de cada deploy, la pone Vercel (Preview).
 * 3. Local: `http://localhost:3000`.
 *
 * En Production sin `NEXT_PUBLIC_SITE_URL` falla en vez de adivinar.
 */
function baseUrl(): string {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL;
  if (process.env.VERCEL_ENV === "production") {
    throw new Error("Falta NEXT_PUBLIC_SITE_URL en Production.");
  }
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3000";
}

function translateAuthError(message: string): string {
  if (message.includes("Invalid login credentials")) {
    return "Mail o contraseña incorrectos.";
  }
  if (message.includes("User already registered")) {
    return "Ya existe una cuenta con ese mail.";
  }
  return "Algo salió mal. Probá de nuevo.";
}

export async function signUpAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = signUpSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { name: parsed.data.name },
      emailRedirectTo: `${baseUrl()}/auth/confirm?next=/app`,
    },
  });
  if (error) return { error: translateAuthError(error.message) };

  redirect("/app");
}

export async function signInAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: translateAuthError(error.message) };

  redirect("/app");
}

export async function signOutAction(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/app/login");
}

export type RequestResetResult = { error: string; sent?: undefined } | { error?: undefined; sent: boolean };

export async function requestPasswordResetAction(
  _prev: RequestResetResult,
  formData: FormData,
): Promise<RequestResetResult> {
  const parsed = requestPasswordResetSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }

  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${baseUrl()}/auth/confirm?next=/app/login/reset`,
  });
  // No confirmamos ni negamos si el mail existe: evita filtrar qué mails
  // están registrados.
  return { sent: true };
}

export async function updatePasswordAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = updatePasswordSchema.safeParse({ password: formData.get("password") });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: translateAuthError(error.message) };

  redirect("/app");
}
