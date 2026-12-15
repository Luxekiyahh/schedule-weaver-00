import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { isPlatformAdmin } from "@/lib/platform-admin.functions";
import { Loader2, ShieldAlert, LayoutDashboard, Users, Activity, Globe } from "lucide-react";
import { ForceDarkTheme } from "@/components/theme/ThemeProvider";

const AdminAccessContext = createContext({ canOpenLuxeDashboard: false });

export function AdminGate({ children }: { children: ReactNode }) {
  const checkAdmin = useServerFn(isPlatformAdmin);
  const [loading, setLoading] = useState(true);
  const [allowed, setAllowed] = useState(false);
  const [canOpenLuxeDashboard, setCanOpenLuxeDashboard] = useState(false);
  const [accessError, setAccessError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setAccessError(false);
    (async () => {
      try {
        const res = await checkAdmin();
        if (cancelled) return;
        setAllowed(res.isPlatformAdmin);
        setCanOpenLuxeDashboard(res.canOpenLuxeDashboard);
      } catch {
        if (!cancelled) setAccessError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  if (accessError) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-6 text-center">
        <h1 className="text-lg font-semibold text-foreground">We couldn't check your admin access</h1>
        <p className="mt-2 text-sm text-muted-foreground">Try again, or sign in if your session has expired.</p>
        <button type="button" onClick={() => setAttempt((value) => value + 1)} className="mt-4 rounded-lg bg-primary px-4 py-2 text-primary-foreground">Try again</button>
        <Link to="/login" className="mt-3 text-sm text-primary">Sign in</Link>
      </div>
    );
  }

  if (!allowed) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-6 text-center">
        <ShieldAlert className="h-10 w-10 text-amber-500" />
        <h1 className="mt-4 text-lg font-semibold text-foreground">Platform admin access required</h1>
        <p className="mt-1 text-sm text-muted-foreground">This area is only available to platform operators.</p>
      </div>
    );
  }

  return (
    <>
      <ForceDarkTheme />
      <AdminAccessContext.Provider value={{ canOpenLuxeDashboard }}>
        <div className="min-h-screen bg-background text-foreground">{children}</div>
      </AdminAccessContext.Provider>
    </>
  );
}


export function AdminNav() {
  const { canOpenLuxeDashboard } = useContext(AdminAccessContext);
  const items = [
    { to: "/admin", label: "Overview", icon: LayoutDashboard },
    { to: "/admin/tenants", label: "Tenants", icon: Users },
    { to: "/admin/health", label: "System health", icon: Activity },
    { to: "/admin/domains", label: "Subdomains", icon: Globe },
  ] as const;
  return (
    <nav className="flex flex-wrap items-center gap-1 border-b border-border bg-card px-6 py-3">
      <span className="mr-3 text-sm font-semibold text-foreground">Procschedule Admin</span>
      {canOpenLuxeDashboard && (
        <Link to="/dashboard/home" className="inline-flex items-center gap-1.5 rounded-lg border border-primary bg-primary/10 px-3 py-1.5 text-sm font-semibold text-primary hover:bg-primary/20">
          <LayoutDashboard className="h-4 w-4" /> Luxe Allure Dashboard
        </Link>
      )}
      {items.map((it) => (
        <Link
          key={it.to}
          to={it.to}
          activeOptions={{ exact: it.to === "/admin" }}
          activeProps={{ className: "bg-primary text-primary-foreground" }}
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-muted"
        >
          <it.icon className="h-4 w-4" />
          {it.label}
        </Link>
      ))}
    </nav>
  );
}
