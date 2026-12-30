import { redirect } from "next/navigation";
import { connection } from "next/server";
import { localMode } from "@/lib/config";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in · ShopScout" };

export default async function LoginPage() {
  await connection();
  if (localMode()) redirect("/scout"); // local dev mode has no login

  return (
    <main className="grid min-h-screen place-items-center p-4">
      <div className="w-full max-w-sm rounded-lg border border-line bg-white p-6">
        <h1 className="text-lg font-semibold">
          Shop<span className="text-accent">Scout</span>
        </h1>
        <p className="mb-5 mt-1 text-sm text-muted">Private tool. Sign in to continue.</p>
        <LoginForm />
      </div>
    </main>
  );
}
