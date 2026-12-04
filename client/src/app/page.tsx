"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Package, RefreshCw, ShieldCheck, Truck, Users } from "lucide-react";
import { DashboardSidebar } from "@/components/dashboard/sidebar";
import { DashboardTopNav } from "@/components/dashboard/top-navbar";
import { StatCard } from "@/components/dashboard/stat-card";
import { QuickActionsDialog } from "@/components/dashboard/quick-actions-dialog";
import { DashboardSkeleton } from "@/components/dashboard/dashboard-skeleton";
import { FlowTable } from "@/components/dashboard/flow-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getReadOnlyContract } from "@/lib/web3";
import { parseTransactionError } from "@/lib/errorUtils";
import { showNotification } from "@/components/Notification";

type DashboardData = {
  productCount: number;
  participantCount: number;
  soldCount: number;
  stageCounts: {
    created: number;
    processing: number;
    inTransit: number;
    forSale: number;
    sold: number;
  };
};

const menuItems = [
  {
    path: "/register-roles",
    title: "Register Roles",
    description: "Register supplier, producer, distributor, and seller actors",
    statKey: "participants",
    icon: Users,
  },
  {
    path: "/order-materials",
    title: "Order Materials",
    description: "Create products on-chain as a registered producer",
    statKey: "products",
    icon: Package,
  },
  {
    path: "/track-materials",
    title: "Track Materials",
    description: "Trace products with timestamps & QR verification",
    statKey: "inTransit",
    icon: ShieldCheck,
  },
  {
    path: "/supply-materials",
    title: "Supply Materials",
    description: "Advance each product through pipeline transactions",
    statKey: "forSale",
    icon: Truck,
  },
];

const defaultDashboardData: DashboardData = {
  productCount: 0,
  participantCount: 0,
  soldCount: 0,
  stageCounts: {
    created: 0,
    processing: 0,
    inTransit: 0,
    forSale: 0,
    sold: 0,
  },
};

export default function Home() {
  const router = useRouter();
  const [search, setSearch] = React.useState("");
  const [isLoading, setIsLoading] = React.useState(true);
  const [connectionHint, setConnectionHint] = React.useState<string | null>(null);
  const [dashboardData, setDashboardData] = React.useState<DashboardData>(defaultDashboardData);

  const loadDashboardData = React.useCallback(async () => {
    try {
      setIsLoading(true);
      setConnectionHint(null);
      const { contract } = await getReadOnlyContract();

      const [productCtr, supplierCtr, producerCtr, distributorCtr, sellerCtr] = await Promise.all([
        contract.methods.productCtr().call(),
        contract.methods.supplierCtr().call(),
        contract.methods.producerCtr().call(),
        contract.methods.distributorCtr().call(),
        contract.methods.sellerCtr().call(),
      ]);

      const productCount = Number(productCtr);
      const participantCount =
        Number(supplierCtr) + Number(producerCtr) + Number(distributorCtr) + Number(sellerCtr);

      const stageCounts = {
        created: 0,
        processing: 0,
        inTransit: 0,
        forSale: 0,
        sold: 0,
      };

      const rows = await Promise.all(
        Array.from({ length: productCount }, (_, idx) =>
          contract.methods.ProductStock(idx + 1).call() as Promise<{ stage?: string | number }>,
        ),
      );

      for (const row of rows) {
        const stage = Number(row.stage ?? 0);
        if (stage === 0) stageCounts.created++;
        else if (stage === 1) stageCounts.processing++;
        else if (stage === 2) stageCounts.inTransit++;
        else if (stage === 3) stageCounts.forSale++;
        else if (stage === 4) stageCounts.sold++;
      }

      setDashboardData({
        productCount,
        participantCount,
        soldCount: stageCounts.sold,
        stageCounts,
      });
    } catch (err: unknown) {
      console.error("Error loading homepage dashboard data:", err);
      const parsed = parseTransactionError(err);
      setConnectionHint(parsed.message);
      showNotification(parsed.message, "warning");
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    queueMicrotask(() => {
      void loadDashboardData();
    });
  }, [loadDashboardData]);

  const stageFlowRows = React.useMemo(
    () => [
      { step: "1", stage: "Product Created", owner: "Producer", status: `${dashboardData.stageCounts.created} batches` },
      { step: "2", stage: "Processing", owner: "Supplier", status: `${dashboardData.stageCounts.processing} batches` },
      { step: "3", stage: "In Transit", owner: "Producer", status: `${dashboardData.stageCounts.inTransit} batches` },
      { step: "4", stage: "For Sale", owner: "Distributor / Seller", status: `${dashboardData.stageCounts.forSale} batches` },
      { step: "5", stage: "Sold", owner: "Seller", status: `${dashboardData.stageCounts.sold} batches` },
    ],
    [dashboardData.stageCounts],
  );

  const statByKey = React.useMemo(
    () => ({
      participants: `${dashboardData.participantCount} registered`,
      products: `${dashboardData.productCount} products`,
      inTransit: `${dashboardData.stageCounts.inTransit} in transit`,
      forSale: `${dashboardData.stageCounts.forSale} for sale`,
    }),
    [dashboardData],
  );

  const filteredItems = React.useMemo(() => {
    const searchValue = search.toLowerCase().trim();
    if (!searchValue) return menuItems;

    return menuItems.filter(
      (item) =>
        item.title.toLowerCase().includes(searchValue) ||
        item.description.toLowerCase().includes(searchValue),
    );
  }, [search]);

  const filteredStageRows = React.useMemo(() => {
    const searchValue = search.toLowerCase().trim();
    if (!searchValue) return stageFlowRows;

    return stageFlowRows.filter(
      (row) =>
        row.stage.toLowerCase().includes(searchValue) ||
        row.owner.toLowerCase().includes(searchValue) ||
        row.step.includes(searchValue),
    );
  }, [search, stageFlowRows]);

  const completionRate =
    dashboardData.productCount > 0
      ? `${Math.round((dashboardData.soldCount / dashboardData.productCount) * 100)}% completion rate`
      : "Products completed at Sold stage";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="flex min-h-screen">
        <DashboardSidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <DashboardTopNav search={search} onSearchChange={setSearch} titleAsH1 />
          <main className="flex-1 space-y-6 p-4 md:p-6">
            {isLoading ? (
              <DashboardSkeleton />
            ) : (
              <>
                {connectionHint && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-sm">
                    <p className="text-foreground">{connectionHint}</p>
                    <Button type="button" variant="outline" size="sm" onClick={loadDashboardData} className="gap-2">
                      <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                      Retry
                    </Button>
                  </div>
                )}

                <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <StatCard title="Total Products" value={dashboardData.productCount.toString()} hint="Live on-chain product count" />
                  <StatCard title="Registered Participants" value={dashboardData.participantCount.toString()} hint="Suppliers + Producers + Distributors + Sellers" />
                  <StatCard title="Sold Products" value={dashboardData.soldCount.toString()} hint={completionRate} />
                </section>

                <section className="grid grid-cols-1 gap-4 xl:grid-cols-[2fr_1fr]">
                  <Card className="shadow-sm">
                    <CardHeader className="flex flex-row items-center justify-between">
                      <div>
                        <CardTitle>Operational Routes</CardTitle>
                        <CardDescription>
                          Continue existing workflows from your core pages.
                        </CardDescription>
                      </div>
                      <QuickActionsDialog />
                    </CardHeader>
                    <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {filteredItems.map((item) => {
                        const Icon = item.icon;
                        return (
                          <button
                            type="button"
                            key={item.path}
                            onClick={() => router.push(item.path)}
                            className="rounded-xl border p-4 text-left transition-all hover:-translate-y-0.5 hover:shadow-md"
                          >
                            <div className="mb-3 flex items-center justify-between">
                              <Icon aria-hidden="true" className="h-5 w-5 text-muted-foreground" />
                              <span className="text-xs text-muted-foreground">
                                {statByKey[item.statKey as keyof typeof statByKey]}
                              </span>
                            </div>
                            <p className="font-medium">{item.title}</p>
                            <p className="mt-1 text-sm text-muted-foreground">
                              {item.description}
                            </p>
                          </button>
                        );
                      })}
                      {filteredItems.length === 0 && (
                        <p className="text-sm text-muted-foreground">
                          No routes matched your search.
                        </p>
                      )}
                    </CardContent>
                  </Card>

                  <Card className="shadow-sm">
                    <CardHeader>
                      <CardTitle>Quick Start</CardTitle>
                      <CardDescription>Recommended step-by-step workflow</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2">
                      <Button variant="outline" className="w-full justify-start" onClick={() => router.push("/register-roles")}>
                        1. Register participant roles
                      </Button>
                      <Button variant="outline" className="w-full justify-start" onClick={() => router.push("/order-materials")}>
                        2. Create product batch
                      </Button>
                      <Button variant="outline" className="w-full justify-start" onClick={() => router.push("/supply-materials")}>
                        3. Advance supply transitions
                      </Button>
                      <Button variant="outline" className="w-full justify-start" onClick={() => router.push("/track-materials")}>
                        4. Track & export QR code
                      </Button>
                    </CardContent>
                  </Card>
                </section>

                <section>
                  <Card className="shadow-sm">
                    <CardHeader className="flex flex-row items-center justify-between gap-2">
                      <div>
                        <CardTitle>Supply Chain Progress</CardTitle>
                        <CardDescription>
                          Real-time stage distribution from on-chain ProductStock.
                        </CardDescription>
                      </div>
                      <Button type="button" variant="ghost" size="sm" onClick={loadDashboardData} className="gap-2">
                        <RefreshCw aria-hidden="true" className="h-4 w-4" />
                        Refresh
                      </Button>
                    </CardHeader>
                    <CardContent>
                      {filteredStageRows.length > 0 ? (
                        <FlowTable rows={filteredStageRows} />
                      ) : (
                        <p className="text-sm text-muted-foreground">No stages matched your search.</p>
                      )}
                    </CardContent>
                  </Card>
                </section>
              </>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
