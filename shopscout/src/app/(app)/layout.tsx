import { Nav } from "@/components/nav";
import { UsageBadge, UsageProvider } from "@/components/usage";
import { requireViewer } from "@/lib/session";
import { scoutSetup } from "@/lib/scout-service";
import { logoutAction } from "../login/actions";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { viewer, store } = await requireViewer();
  const { sample, group, limit } = scoutSetup();
  const used = await store.usageThisMonth(group);

  return (
    <UsageProvider initial={{ used, limit, sample }}>
      <div className="flex min-h-screen flex-col md:flex-row">
        <aside className="border-b border-line bg-white md:w-52 md:shrink-0 md:border-r md:border-b-0">
          <div className="flex items-center justify-between gap-3 px-4 py-3 md:block md:py-5">
            <div className="text-base font-semibold tracking-tight">
              Shop<span className="text-accent">Scout</span>
            </div>
            <div className="md:mt-6">
              <Nav />
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex flex-wrap items-center justify-end gap-2 border-b border-line bg-white px-4 py-2">
            {sample && (
              <span className="rounded-md bg-amber-100 px-2 py-1 text-xs font-medium text-amber-900">
                Sample data mode
              </span>
            )}
            {viewer.local && (
              <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">
                Local dev database · no login
              </span>
            )}
            <UsageBadge />
            {!viewer.local && (
              <form action={logoutAction}>
                <button className="rounded-md px-2 py-1 text-xs text-muted hover:text-ink" type="submit">
                  Log out
                </button>
              </form>
            )}
          </header>
          <main className="min-w-0 flex-1 p-3 md:p-5">{children}</main>
        </div>
      </div>
    </UsageProvider>
  );
}
