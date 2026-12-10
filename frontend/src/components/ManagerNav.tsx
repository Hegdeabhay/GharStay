import { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { useApp } from "../lib/app";

const LINKS = [
  ["/manager/dashboard", "Dashboard & Calendar"],
  ["/manager/inbox", "Unified Inbox"],
  ["/manager/pricing", "PriceOptimizer"],
  ["/manager/automation", "Automation & Cleaning"],
  ["/manager/owners", "Owner Report"],
  ["/manager/website", "Direct Website"],
] as const;

export default function ManagerNav({ title, children }: { title: string; children: ReactNode }) {
  const { user } = useApp();
  const { pathname } = useLocation();

  if (user && user.role !== "admin" && !user.email_verified) {
    return (
      <div className="mx-auto my-12 max-w-lg px-4">
        <div className="card space-y-3 border-coral bg-red-50/70 text-center">
          <h1 className="text-xl font-bold text-coral-dark">Email Verification Required</h1>
          <p className="text-sm text-ink/80">
            Property Managers must verify their email to access the Manager Dashboard.
          </p>
          <Link to="/profile" className="btn inline-flex">Go to Profile to Verify</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="badge bg-forest text-cream">PRO MANAGER</span>
          <h1 className="mt-1 text-3xl font-bold text-forest">{title}</h1>
        </div>
        <nav className="flex flex-wrap gap-2">
          {LINKS.map(([to, label]) => (
            <Link
              key={to}
              to={to}
              className={pathname === to ? "btn !py-2 text-xs" : "btn-ghost !py-2 text-xs"}
            >
              {label}
            </Link>
          ))}
        </nav>
      </div>
      {children}
    </div>
  );
}
