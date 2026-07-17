"use client";

import * as React from "react";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Building2,
  Check,
  ChevronRight,
  Info,
  LayoutDashboard,
  Plus,
  ScrollText,
  Search,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { Avatar, Badge, Button, Card, CardHeader, Dot, EmptyState, PageHeader, Stat, type Tone } from "@/components/ui";
import { BrandMark } from "@/components/brand-mark";
import { ThemeToggle } from "@/components/theme";
import { cn, formatDate, formatDateTime } from "@/lib/utils";

type View = "Overview" | "Companies" | "System logs";
type Company = { id: string; name: string; slug: string; createdAt: string; employeeCount: number; userCount: number; openRoles: number };
type User = { id: string; employeeId: string; name: string; email: string; title: string; department: string; role: string; createdAt: string };
type Log = { id: string; kind: string; severity: string; message: string; company: string; at: string };
type Metrics = { companies: number; users: number; activeCompanies: number; failures: number };

type Status = "connecting" | "live" | "error";

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`/api/hr/platform-admin/${path}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`Platform API returned ${response.status}`);
  return response.json();
}

// Mirrors slugify() in ninja-hr-backend/src/platform/database/slug.ts so the
// modal previews the slug the server will actually assign. The server is
// authoritative and may still append -2 to break a collision.
function slugify(value: string) {
  return value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export function PlatformAdmin({ apiConfigured }: { apiConfigured: boolean }) {
  const [view, setView] = useState<View>("Overview");
  // Everything starts empty and is filled from the API. There is no demo
  // fallback: a failed load surfaces as an error, because silently showing
  // invented companies made a broken backend look like a working one.
  const [companies, setCompanies] = useState<Company[]>([]);
  const [metrics, setMetrics] = useState<Metrics>({ companies: 0, users: 0, activeCompanies: 0, failures: 0 });
  const [logs, setLogs] = useState<Log[]>([]);
  const [users, setUsers] = useState<Record<string, User[]>>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [severity, setSeverity] = useState("all");
  const [status, setStatus] = useState<Status>(apiConfigured ? "connecting" : "error");
  const [error, setError] = useState(
    apiConfigured ? "" : "NINJA_HR_INTERNAL_KEY and NINJA_HR_PLATFORM_KEY must both be set in .env.local.",
  );
  const [toast, setToast] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!apiConfigured) return;
    Promise.all([getJson<{ metrics: Metrics; companies: Company[]; recentLogs: Log[] }>("overview"), getJson<Log[]>("logs?limit=100")])
      .then(([overview, platformLogs]) => {
        setMetrics(overview.metrics);
        setCompanies(overview.companies);
        setLogs(platformLogs);
        setStatus("live");
        setError("");
      })
      .catch((cause: Error) => {
        setStatus("error");
        setError(cause.message);
      });
  }, [apiConfigured]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(""), 2600);
    return () => window.clearTimeout(id);
  }, [toast]);

  const filteredCompanies = useMemo(
    () => companies.filter((company) => `${company.name} ${company.slug}`.toLowerCase().includes(search.toLowerCase())),
    [companies, search],
  );
  const filteredLogs = useMemo(() => logs.filter((log) => severity === "all" || log.severity === severity), [logs, severity]);

  const nav = (next: View) => {
    setView(next);
    setExpanded(null);
  };

  async function loadUsers(companyId: string) {
    if (expanded === companyId) return setExpanded(null);
    setExpanded(companyId);
    if (!apiConfigured || users[companyId]) return;
    try {
      const rows = await getJson<User[]>(`companies/${companyId}/users`);
      setUsers((current) => ({ ...current, [companyId]: rows }));
    } catch {
      setToast("Could not load company users.");
    }
  }

  // The server slugifies `name` itself and returns the authoritative row, so the
  // created company comes straight from the response rather than being guessed
  // locally and reconciled.
  async function createCompany(name: string) {
    try {
      const response = await fetch("/api/hr/platform-admin/companies", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!response.ok) throw new Error();
      const created: Company = await response.json();
      setCompanies((items) => [created, ...items]);
      setMetrics((value) => ({ ...value, companies: value.companies + 1 }));
      setCreating(false);
      setToast(`${created.name} created.`);
    } catch {
      setToast("Company creation failed.");
    }
  }

  async function removeCompany(company: Company) {
    // A company delete cascades to every row it owns and cannot be undone, so
    // this asks for the name to be typed rather than accepting a reflex OK.
    const typed = window.prompt(
      `Deleting ${company.name} also deletes its ${company.employeeCount} employees, ${company.userCount} users, and all candidates, documents and history. This cannot be undone.\n\nType the company name to confirm:`,
    );
    if (typed !== company.name) {
      if (typed !== null) setToast("Name did not match — nothing deleted.");
      return;
    }
    const response = await fetch(`/api/hr/platform-admin/companies/${company.id}`, { method: "DELETE" });
    if (!response.ok) return setToast("Company deletion failed.");

    setCompanies((items) => items.filter((item) => item.id !== company.id));
    setUsers((current) => {
      const next = { ...current };
      delete next[company.id];
      return next;
    });
    setMetrics((value) => ({
      ...value,
      companies: value.companies - 1,
      users: Math.max(0, value.users - company.userCount),
      activeCompanies: Math.max(0, value.activeCompanies - (company.userCount > 0 ? 1 : 0)),
    }));
    setToast(`${company.name} deleted.`);
  }

  async function removeUser(companyId: string, user: User) {
    if (!window.confirm(`Delete ${user.name}'s login? Their employee record stays in HR.`)) return;
    const response = await fetch(`/api/hr/platform-admin/users/${user.id}`, { method: "DELETE" });
    if (!response.ok) return setToast("User deletion failed.");

    setUsers((current) => ({ ...current, [companyId]: (current[companyId] ?? []).filter((item) => item.id !== user.id) }));
    setCompanies((items) => items.map((item) => (item.id === companyId ? { ...item, userCount: Math.max(0, item.userCount - 1) } : item)));
    setMetrics((value) => ({ ...value, users: Math.max(0, value.users - 1) }));
    setToast(`${user.name} deleted.`);
  }

  return (
    <div className="min-h-screen bg-background">
      <Sidebar view={view} failures={metrics.failures} onNavigate={nav} />
      <div className="pl-60">
        <Topbar
          status={status}
          search={search}
          onSearch={(value) => {
            setSearch(value);
            if (value && view !== "Companies") setView("Companies");
          }}
        />
        <main className="mx-auto max-w-[1500px] px-6 py-7">
          {status === "error" && (
            <div className="mb-4 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 dark:border-red-900/50 dark:bg-red-950/30">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              <div>
                <p className="text-sm font-semibold text-red-900 dark:text-red-200">Could not reach the NinjaHR platform API</p>
                <p className="mt-0.5 text-xs text-red-800/80 dark:text-red-300/80">
                  {error} Showing no data rather than placeholders — the console never invents companies.
                </p>
              </div>
            </div>
          )}
          {view === "Overview" && (
            <Overview metrics={metrics} companies={companies} logs={logs} onViewCompanies={() => nav("Companies")} onViewLogs={() => nav("System logs")} />
          )}
          {view === "Companies" && (
            <Companies
              companies={filteredCompanies}
              total={companies.length}
              users={users}
              expanded={expanded}
              search={search}
              onCreate={() => setCreating(true)}
              onExpand={loadUsers}
              onDelete={removeCompany}
              onDeleteUser={removeUser}
            />
          )}
          {view === "System logs" && <Logs logs={filteredLogs} severity={severity} setSeverity={setSeverity} />}
        </main>
      </div>

      {creating && <CreateCompanyModal onClose={() => setCreating(false)} onCreate={createCompany} />}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 rounded-2xl border border-line bg-card px-4 py-3 text-sm font-medium text-ink shadow-pop">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white">
            <Check className="h-3.5 w-3.5" />
          </span>
          {toast}
        </div>
      )}
    </div>
  );
}

/* ------------------------------- Shell ------------------------------ */

const navItems: { label: View; icon: React.ComponentType<{ className?: string }> }[] = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Companies", icon: Building2 },
  { label: "System logs", icon: ScrollText },
];

function Sidebar({ view, failures, onNavigate }: { view: View; failures: number; onNavigate: (next: View) => void }) {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 flex w-60 flex-col border-r border-line bg-card">
      <button onClick={() => onNavigate("Overview")} className="flex items-center gap-2.5 px-5 pb-4 pt-5 text-left">
        <BrandMark consoleLabel="Control Plane" />
      </button>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-2">
        <div>
          <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-wider text-ink-faint">Platform operations</p>
          <div className="space-y-0.5">
            {navItems.map(({ label, icon: Icon }) => (
              <button key={label} onClick={() => onNavigate(label)} className={cn("nav-link w-full", view === label && "nav-link-active")}>
                <Icon className="h-[18px] w-[18px]" />
                <span className="flex-1 text-left">{label}</span>
                {label === "System logs" && failures > 0 && <Badge tone="red">{failures}</Badge>}
              </button>
            ))}
          </div>
        </div>
      </nav>

      <div className="px-5 pb-5 pt-2">
        <div className="rounded-xl border border-line bg-canvas px-3.5 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-faint">Signed in as</p>
          <p className="mt-1 text-sm font-semibold text-ink">Platform owner</p>
          <p className="text-xs text-ink-muted">Global access · protected</p>
        </div>
      </div>
    </aside>
  );
}

function Topbar({ status, search, onSearch }: { status: string; search: string; onSearch: (value: string) => void }) {
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-4 border-b border-line bg-card/80 px-6 backdrop-blur">
      <div className="relative w-full max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
        <input
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          placeholder="Search companies or slugs…"
          className="w-full rounded-xl border border-line bg-canvas py-2 pl-9 pr-4 text-sm text-ink outline-none transition placeholder:text-ink-faint hover:border-brand-300 focus:border-brand-400 focus:bg-card focus:ring-2 focus:ring-brand-100"
        />
      </div>

      <div className="ml-auto flex items-center gap-2">
        <Badge tone={status === "live" ? "green" : status === "connecting" ? "amber" : "red"}>
          <Dot tone={status === "live" ? "green" : status === "connecting" ? "amber" : "red"} />
          {status === "live" ? "API connected" : status === "connecting" ? "Connecting" : "API unavailable"}
        </Badge>
        <ThemeToggle />
        <button className="relative rounded-lg p-2 text-ink-muted hover:bg-canvas" aria-label="Notifications">
          <Bell className="h-[18px] w-[18px]" />
          <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-red-500" />
        </button>
        <div className="ml-1">
          <Avatar name="Platform Owner" size={32} />
        </div>
      </div>
    </header>
  );
}

/* ------------------------------ Overview ---------------------------- */

function Overview({
  metrics,
  companies,
  logs,
  onViewCompanies,
  onViewLogs,
}: {
  metrics: Metrics;
  companies: Company[];
  logs: Log[];
  onViewCompanies: () => void;
  onViewLogs: () => void;
}) {
  const errors = logs.filter((log) => log.severity === "error").length;
  const warnings = logs.filter((log) => log.severity === "warning").length;
  const info = logs.filter((log) => log.severity === "info").length;
  return (
    <>
      <PageHeader
        title="Good morning, operator"
        subtitle="One view across every workspace on your platform."
        action={
          <Button onClick={onViewCompanies}>
            <Building2 className="h-4 w-4" />
            Manage companies
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Companies" value={metrics.companies} hint={`${metrics.activeCompanies} active workspaces`} tone="brand" />
        <Stat label="Users" value={metrics.users} hint="Across all companies" tone="sky" />
        <Stat label="Active workspaces" value={metrics.activeCompanies} hint="With provisioned people" tone="green" />
        <Stat label="Needs attention" value={metrics.failures} hint="Errors or failed runs" tone={metrics.failures > 0 ? "red" : "green"} />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card className="card-pad">
          <CardHeader title="Company directory" action={<SeeAllButton label="View all" onClick={onViewCompanies} />} />
          <p className="mt-0.5 text-xs text-ink-muted">Most recently created workspaces</p>
          <div className="mt-3 divide-y divide-line">
            {companies.slice(0, 5).map((company) => (
              <button key={company.id} onClick={onViewCompanies} className="flex w-full items-center gap-3 py-3 text-left">
                <CompanySymbol name={company.name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">{company.name}</p>
                  <p className="truncate text-xs text-ink-muted">{company.slug}</p>
                </div>
                <p className="text-sm font-semibold text-ink">
                  {company.userCount} <span className="text-xs font-normal text-ink-faint">users</span>
                </p>
                <ChevronRight className="h-4 w-4 text-ink-faint" />
              </button>
            ))}
          </div>
        </Card>

        <Card className="card-pad">
          <CardHeader title="System health" action={<SeeAllButton label="Open logs" onClick={onViewLogs} />} />
          <p className="mt-0.5 text-xs text-ink-muted">Persisted platform events</p>
          <div className="mt-4 space-y-3">
            <HealthLine tone="red" label="Errors" count={errors} total={logs.length} />
            <HealthLine tone="amber" label="Warnings" count={warnings} total={logs.length} />
            <HealthLine tone="green" label="Info events" count={info} total={logs.length} />
          </div>
        </Card>
      </div>

      <Card className="card-pad mt-4">
        <CardHeader title="Latest activity" action={<SeeAllButton label="See all logs" onClick={onViewLogs} />} />
        <p className="mt-0.5 text-xs text-ink-muted">Cross-company audit and system events</p>
        <LogRows logs={logs.slice(0, 5)} className="mt-2" />
      </Card>
    </>
  );
}

function SeeAllButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 transition-colors hover:text-brand-700 dark:text-brand-400">
      {label}
      <ArrowRight className="h-3.5 w-3.5" />
    </button>
  );
}

function HealthLine({ tone, label, count, total }: { tone: Tone; label: string; count: number; total: number }) {
  const map: Record<string, string> = { red: "bg-red-500", amber: "bg-amber-500", green: "bg-emerald-500" };
  return (
    <div>
      <div className="flex items-center justify-between text-sm">
        <span className="inline-flex items-center gap-2 text-ink-soft">
          <Dot tone={tone} />
          {label}
        </span>
        <span className="font-semibold text-ink">{count}</span>
      </div>
      <div className="mt-1.5 h-1.5 w-full rounded-full bg-line">
        <div className={cn("h-full rounded-full transition-all", map[tone])} style={{ width: `${total ? (count / total) * 100 : 0}%` }} />
      </div>
    </div>
  );
}

function CompanySymbol({ name }: { name: string }) {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-sm font-bold text-brand-700 dark:text-brand-300">
      {name.slice(0, 1)}
    </span>
  );
}

/* ----------------------------- Companies ---------------------------- */

function Companies({
  companies,
  total,
  users,
  expanded,
  search,
  onCreate,
  onExpand,
  onDelete,
  onDeleteUser,
}: {
  companies: Company[];
  total: number;
  users: Record<string, User[]>;
  expanded: string | null;
  search: string;
  onCreate: () => void;
  onExpand: (id: string) => void;
  onDelete: (company: Company) => void;
  onDeleteUser: (companyId: string, user: User) => void;
}) {
  return (
    <>
      <PageHeader
        title="Companies"
        subtitle={`${total} workspaces created on your platform.`}
        action={
          <Button onClick={onCreate}>
            <Plus className="h-4 w-4" />
            Create company
          </Button>
        }
      />

      <Card>
        <div className="hidden grid-cols-[24px_minmax(240px,1.5fr)_0.6fr_0.6fr_0.9fr_100px] items-center gap-3 border-b border-line px-5 py-3 text-[10px] font-semibold uppercase tracking-wider text-ink-faint md:grid">
          <span />
          <span>Company</span>
          <span>Users</span>
          <span>Open roles</span>
          <span>Created</span>
          <span className="text-right">Actions</span>
        </div>

        {companies.map((company) => (
          <div key={company.id} className="border-b border-line last:border-b-0">
            <div className="grid grid-cols-[24px_minmax(0,1.5fr)_100px] items-center gap-3 px-5 py-3.5 md:grid-cols-[24px_minmax(240px,1.5fr)_0.6fr_0.6fr_0.9fr_100px]">
              <button
                onClick={() => onExpand(company.id)}
                aria-label={`View ${company.name} users`}
                className={cn("rounded-md p-0.5 text-ink-faint transition-transform hover:text-ink", expanded === company.id && "rotate-90 text-brand-600 dark:text-brand-400")}
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <div className="flex min-w-0 items-center gap-3">
                <CompanySymbol name={company.name} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">{company.name}</p>
                  <p className="truncate text-xs text-ink-muted">{company.slug}</p>
                </div>
              </div>
              <p className="hidden text-sm font-semibold text-ink md:block">{company.userCount}</p>
              <p className="hidden text-sm text-ink-soft md:block">{company.openRoles}</p>
              <p className="hidden text-xs text-ink-muted md:block">{formatDate(company.createdAt)}</p>
              <div className="flex justify-end">
                <Button variant="outline" size="sm" onClick={() => onDelete(company)} className="text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10">
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </Button>
              </div>
            </div>

            {expanded === company.id && (
              <div className="border-t border-line bg-canvas px-5 py-4 md:pl-14">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-sm font-semibold text-ink">Users in {company.name}</p>
                  <p className="text-xs text-ink-muted">{(users[company.id] ?? []).length} accounts</p>
                </div>
                <div className="divide-y divide-line">
                  {(users[company.id] ?? []).map((user) => (
                    <div key={user.id} className="flex flex-wrap items-center gap-3 py-3">
                      <Avatar name={user.name} size={32} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-ink">{user.name}</p>
                        <p className="truncate text-xs text-ink-muted">
                          {user.email} · {user.title}
                        </p>
                      </div>
                      <Badge tone={user.role === "HR_ADMIN" ? "violet" : "gray"}>{user.role}</Badge>
                      <Button variant="ghost" size="sm" onClick={() => onDeleteUser(company.id, user)} className="text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10">
                        Delete user
                      </Button>
                    </div>
                  ))}
                  {!(users[company.id] ?? []).length && <p className="py-3 text-sm text-ink-muted">No users in this workspace yet.</p>}
                </div>
              </div>
            )}
          </div>
        ))}

        {!companies.length && (
          <div className="p-5">
            <EmptyState icon={<Search className="h-6 w-6" />} title={`No companies match “${search}”`} description="Try a different name or slug." />
          </div>
        )}
      </Card>
    </>
  );
}

function CreateCompanyModal({ onClose, onCreate }: { onClose: () => void; onCreate: (name: string) => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      await onCreate(name.trim());
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-sm" onClick={onClose}>
      <Card className="w-full max-w-md p-6 shadow-pop" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-ink">Create company</h2>
            <p className="mt-1 text-sm text-ink-muted">Provision a new workspace on the platform.</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-ink-faint transition-colors hover:bg-canvas hover:text-ink" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <form onSubmit={submit} className="mt-5">
          <label className="field-label" htmlFor="company-name">
            Company name
          </label>
          <input
            id="company-name"
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Acme Robotics"
            className="field-input"
          />
          <p className="mt-1.5 text-xs text-ink-faint">Slug: {slugify(name) || "—"}</p>
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim() || busy}>
              <Plus className="h-4 w-4" />
              Create company
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

/* -------------------------------- Logs ------------------------------ */

function Logs({ logs, severity, setSeverity }: { logs: Log[]; severity: string; setSeverity: (value: string) => void }) {
  return (
    <>
      <PageHeader title="System logs" subtitle="Audit events, moderation warnings, and failed platform runs." />
      <Card>
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <p className="text-sm font-semibold text-ink">Event stream</p>
            <p className="text-xs text-ink-muted">{logs.length} events</p>
          </div>
          <select value={severity} onChange={(event) => setSeverity(event.target.value)} className="field-input w-auto py-2">
            <option value="all">All severities</option>
            <option value="error">Errors</option>
            <option value="warning">Warnings</option>
            <option value="info">Info</option>
          </select>
        </div>
        <div className="px-5 py-2">
          <LogRows logs={logs} />
          {!logs.length && (
            <div className="py-3">
              <EmptyState title="No logs for this severity" />
            </div>
          )}
        </div>
      </Card>
    </>
  );
}

const severityMeta: Record<string, { icon: React.ComponentType<{ className?: string }>; tone: Tone }> = {
  error: { icon: XCircle, tone: "red" },
  warning: { icon: AlertTriangle, tone: "amber" },
  info: { icon: Info, tone: "green" },
};

function LogRows({ logs, className }: { logs: Log[]; className?: string }) {
  return (
    <div className={cn("divide-y divide-line", className)}>
      {logs.map((log) => {
        const meta = severityMeta[log.severity] ?? severityMeta.info;
        const Icon = meta.icon;
        return (
          <div key={log.id} className="flex flex-wrap items-center gap-3 py-3">
            <Badge tone={meta.tone} className="h-8 w-8 justify-center rounded-xl p-0">
              <Icon className="h-4 w-4" />
            </Badge>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-ink">{log.message}</p>
              <p className="truncate text-xs text-ink-muted">
                {log.kind} · {log.company}
              </p>
            </div>
            <time className="text-xs text-ink-faint">{formatDateTime(log.at)}</time>
            <Badge tone={meta.tone} className="uppercase">
              {log.severity}
            </Badge>
          </div>
        );
      })}
    </div>
  );
}
