"use client";

import {
  Activity,
  Building2,
  ChartColumn,
  Cpu,
  Files,
  Layers,
  KeyRound, LogOut,
  Menu,
  Plus,
  ThumbsUp,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ButtonLink } from "@/components/ui/button";
import { useDemoUsers, useSignOut } from "@/features/auth/api";
import { useUser } from "@/features/auth/session";
import { ConversationList } from "@/features/chat/components/conversation-list";
import { cn } from "@/lib/cn";
import { canManageModels, isPlatformAdmin } from "@/lib/permissions";
import type { User } from "@/types/api";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  show?: (user: User) => boolean;
}

const isCustomerAdmin = (user: User) => canManageModels(user) && !isPlatformAdmin(user);

const groups: { label: string; items: NavItem[] }[] = [
  {
    label: "Training studio",
    items: [
      { href: "/datasets", label: "Data sets", icon: Files, show: isCustomerAdmin },
      { href: "/training", label: "Training", icon: Cpu, show: isCustomerAdmin },
      { href: "/models", label: "Model versions", icon: Layers, show: canManageModels },
    ],
  },
  {
    label: "Admin",
    items: [
      { href: "/dashboard", label: "Usage", icon: ChartColumn, show: isCustomerAdmin },
      { href: "/feedback", label: "Feedback", icon: ThumbsUp, show: isCustomerAdmin },
      { href: "/activity", label: "Activity log", icon: Activity, show: canManageModels },
      { href: "/customers", label: "Customers", icon: Building2, show: isPlatformAdmin },
    ],
  },
];

function Navigation({ onNavigate }: { onNavigate: () => void }) {
  const user = useUser();
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="space-y-5">
      {groups.map((group) => {
        const items = group.items.filter((item) => !item.show || item.show(user));
        if (items.length === 0) return null;
        return (
          <div key={group.label}>
            <p className="mb-1 px-3 text-xs text-ink-soft">{group.label}</p>
            <ul className="space-y-0.5">
              {items.map(({ href, label, icon: Icon }) => {
                const active = pathname === href || pathname.startsWith(`${href}/`);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex h-9 items-center gap-2.5 rounded-md px-3",
                        active
                          ? "bg-brand-tint font-medium text-brand-deep"
                          : "text-ink-soft hover:bg-ink/5 hover:text-ink",
                      )}
                    >
                      <Icon className="size-4" /> {label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

function Account() {
  const user = useUser();
  const router = useRouter();
  const signOut = useSignOut();
  // Demo accounts have no password to change.
  const demo = useDemoUsers();
  return (
    <div className="flex items-center gap-2 border-t border-line px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{user.name}</p>
        <p className="truncate text-xs text-ink-soft">{user.title}</p>
      </div>
      {demo.isError && (
        <Link href="/account" aria-label="Change password" title="Change password"
          className="rounded-md p-2 text-ink-soft hover:bg-ink/5 hover:text-ink">
          <KeyRound className="size-4" />
        </Link>
      )}
      <button
        type="button"
        aria-label="Sign out"
        title="Sign out"
        onClick={() => signOut.mutate(undefined, { onSuccess: () => router.replace("/login") })}
        className="rounded-md p-2 text-ink-soft hover:bg-ink/5 hover:text-ink"
      >
        <LogOut className="size-4" />
      </button>
    </div>
  );
}

export function AppShell({ isDemo, children }: { isDemo: boolean; children: ReactNode }) {
  const user = useUser();
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);

  return (
    <div className="flex h-dvh flex-col lg:flex-row">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface px-4 lg:hidden">
        <span className="font-semibold">Knowledge Copilot</span>
        <button
          type="button"
          aria-label="Open menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(true)}
          className="rounded-md p-2 hover:bg-ink/5"
        >
          <Menu className="size-5" />
        </button>
      </header>

      {menuOpen && <div className="fixed inset-0 z-30 bg-ink/40 lg:hidden" onClick={closeMenu} />}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 w-60 flex-col border-r border-line bg-surface lg:static lg:flex",
          menuOpen ? "flex" : "hidden",
        )}
      >
        <div className="flex items-start justify-between px-6 pt-5 pb-3">
          <div className="min-w-0">
            <p className="font-semibold">Knowledge Copilot</p>
            <p className="truncate text-sm text-ink-soft">{user.customer_name}</p>
          </div>
          <button type="button" aria-label="Close menu" onClick={closeMenu} className="p-1 lg:hidden">
            <X className="size-4" />
          </button>
        </div>
        <div className="px-3 pb-3">
          <ButtonLink href="/chat" variant="secondary" className="w-full" onClick={closeMenu}>
            <Plus /> New conversation
          </ButtonLink>
        </div>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-2">
          <Navigation onNavigate={closeMenu} />
          <ConversationList onNavigate={closeMenu} />
        </div>
        {isDemo && (
          <p className="mx-4 mb-3 rounded-md bg-warn-tint px-3 py-2 text-xs text-warn">
            Demo data. Scores, costs and training runs are samples, not real results.
          </p>
        )}
        <Account />
      </aside>

      <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">{children}</main>
    </div>
  );
}
