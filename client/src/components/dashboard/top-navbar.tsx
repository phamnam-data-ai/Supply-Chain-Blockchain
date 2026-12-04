"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Check, Copy, Menu, Wallet } from "lucide-react";
import { ThemeToggle } from "@/components/dashboard/theme-toggle";
import { navItems } from "@/components/dashboard/sidebar";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getActiveAccount, getCurrentChainId, getSilentAccount } from "@/lib/web3";
import { type ActorRoleFlags, getWalletRoleFlags } from "@/lib/contractUtils";
import { shortenAddress } from "@/lib/supplyChain";
import { showNotification } from "@/components/Notification";

type DashboardTopNavProps = {
  search?: string;
  onSearchChange?: (value: string) => void;
  heading?: string;
  subheading?: string;
  titleAsH1?: boolean;
};

export function DashboardTopNav({
  search,
  onSearchChange,
  heading = "Supply Chain Manager",
  subheading = "Dashboard",
  titleAsH1 = false,
}: DashboardTopNavProps) {
  const pathname = usePathname();
  const [account, setAccount] = React.useState<string | null>(null);
  const [chainId, setChainId] = React.useState<string | null>(null);
  const [roles, setRoles] = React.useState<ActorRoleFlags | null>(null);
  const [copied, setCopied] = React.useState(false);

  const refreshWalletInfo = React.useCallback(async () => {
    const [silentAcc, currentChain] = await Promise.all([
      getSilentAccount(),
      getCurrentChainId(),
    ]);
    setAccount(silentAcc);
    setChainId(currentChain);
    if (silentAcc) {
      const flags = await getWalletRoleFlags(silentAcc);
      setRoles(flags);
    } else {
      setRoles(null);
    }
  }, []);

  React.useEffect(() => {
    queueMicrotask(() => {
      void refreshWalletInfo();
    });
  }, [refreshWalletInfo]);

  const handleConnect = async () => {
    try {
      const connected = await getActiveAccount();
      setAccount(connected);
      const [currentChain, flags] = await Promise.all([
        getCurrentChainId(),
        getWalletRoleFlags(connected),
      ]);
      setChainId(currentChain);
      setRoles(flags);
      showNotification("Wallet connected.", "success");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not connect wallet";
      showNotification(msg, "error");
    }
  };

  const handleCopyAddress = async () => {
    if (!account) return;
    try {
      await navigator.clipboard.writeText(account);
      setCopied(true);
      showNotification("Wallet address copied to clipboard.", "info", 2500);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showNotification("Failed to copy address.", "error");
    }
  };

  const roleLabels = React.useMemo(() => {
    if (!roles) return [];
    const list: string[] = [];
    if (roles.isOwner) list.push("Owner");
    if (roles.isSupplier) list.push("Supplier");
    if (roles.isProducer) list.push("Producer");
    if (roles.isDistributor) list.push("Distributor");
    if (roles.isSeller) list.push("Seller");
    return list;
  }, [roles]);

  return (
    <header className="sticky top-0 z-10 border-b bg-background/80 backdrop-blur supports-backdrop-filter:bg-background/60">
      <div className="flex h-16 items-center justify-between gap-3 px-4 md:px-6">
        <div className="flex items-center gap-3">
          <Dialog>
            <DialogTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Open navigation menu"
                className="md:hidden"
              >
                <Menu aria-hidden="true" className="h-4 w-4" />
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-xs">
              <DialogHeader>
                <DialogTitle>Navigation</DialogTitle>
                <DialogDescription>
                  Switch between supply chain operations.
                </DialogDescription>
              </DialogHeader>
              <nav aria-label="Mobile" className="grid gap-1 pt-2">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = pathname === item.href;
                  return (
                    <DialogClose asChild key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={isActive ? "page" : undefined}
                        className={cn(
                          "flex items-center gap-3 rounded-lg border-l-2 border-transparent px-3 py-2.5 text-sm transition-colors",
                          "hover:bg-accent hover:text-accent-foreground",
                          isActive && "border-primary bg-accent font-semibold text-accent-foreground",
                        )}
                      >
                        <Icon aria-hidden="true" className="h-4 w-4" />
                        <span>{item.label}</span>
                      </Link>
                    </DialogClose>
                  );
                })}
              </nav>
            </DialogContent>
          </Dialog>

          <div>
            <p className="text-xs text-muted-foreground sm:text-sm">{subheading}</p>
            {titleAsH1 ? (
              <h1 className="text-base font-semibold sm:text-lg">{heading}</h1>
            ) : (
              <p className="text-base font-semibold sm:text-lg">{heading}</p>
            )}
          </div>
        </div>

        <div className="flex flex-1 items-center justify-end gap-2 sm:gap-3">
          {typeof search === "string" && onSearchChange ? (
            <search className="hidden max-w-xs flex-1 sm:block">
              <Input
                type="search"
                name="dashboard-search"
                aria-label="Search route or stage"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={search}
                onChange={(event) => onSearchChange(event.target.value)}
                placeholder="Search route or stage..."
              />
            </search>
          ) : null}
          <ThemeToggle />

          {account ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-2 rounded-full font-mono text-xs">
                  <span aria-hidden="true" className="h-2 w-2 rounded-full bg-emerald-500" />
                  <span>{shortenAddress(account)}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel className="space-y-1">
                  <div className="text-xs font-normal text-muted-foreground">Connected Wallet</div>
                  <div className="break-all font-mono text-xs">{account}</div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <div className="px-2 py-1.5 text-xs">
                  <div className="mb-1 text-muted-foreground">
                    Network Chain ID: <span className="font-mono font-semibold text-foreground">{chainId ?? "—"}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {roleLabels.length > 0 ? (
                      roleLabels.map((role) => (
                        <Badge key={role} variant="secondary" className="text-[11px]">
                          {role}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-muted-foreground">No contract role assigned</span>
                    )}
                  </div>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleCopyAddress} className="cursor-pointer gap-2">
                  {copied ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
                  <span>{copied ? "Copied!" : "Copy wallet address"}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Button type="button" variant="outline" size="sm" onClick={handleConnect} className="gap-2 rounded-full">
              <Wallet aria-hidden="true" className="h-4 w-4" />
              <span className="hidden sm:inline">Connect Wallet</span>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
