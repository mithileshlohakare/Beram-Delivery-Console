"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useApi } from "@/components/hooks";
import { Badge, DataTable, ErrorBox } from "@/components/ui";
import { fmtDate, inr } from "@/lib/api";

export default function RiderOrders() {
  const router = useRouter(); const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi(`/rider/orders?scope=active&page=${page}`, 4000);
  return (
    <div className="space-y-4"><h1 className="text-xl font-semibold">My orders</h1>
      {error && <ErrorBox msg={error} retry={reload} />}
      <DataTable rows={data?.items || []} loading={loading} total={data?.total} page={page} pageSize={20} onPage={setPage} emptyText="No active orders" onRow={(o: any) => router.push(`/rider/orders/${o.id}`)}
        cols={[{ key: "code", label: "Order" }, { key: "customer_name", label: "Customer" }, { key: "address", label: "Address" }, { key: "store_name", label: "Store" },
          { key: "total_amount", label: "Total", render: (o: any) => inr(o.total_amount) }, { key: "status", label: "Status", render: (o: any) => <Badge v={o.status} /> },
          { key: "eta", label: "ETA", render: (o: any) => fmtDate(o.eta) }]} />
    </div>
  );
}
