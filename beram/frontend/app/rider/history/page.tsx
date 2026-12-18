"use client";
import { useState } from "react";
import { useApi } from "@/components/hooks";
import { Badge, DataTable, ErrorBox } from "@/components/ui";
import { fmtDate, inr } from "@/lib/api";

export default function History() {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi(`/rider/orders?scope=history&page=${page}&page_size=15`);
  return (
    <div className="space-y-4"><h1 className="text-xl font-semibold">Delivery history</h1>
      {error && <ErrorBox msg={error} retry={reload} />}
      <DataTable rows={data?.items || []} loading={loading} total={data?.total} page={page} pageSize={15} onPage={setPage} emptyText="No finished deliveries yet"
        cols={[{ key: "code", label: "Order" }, { key: "customer_name", label: "Customer" }, { key: "store_name", label: "Store" },
          { key: "total_amount", label: "Total", render: (o: any) => inr(o.total_amount) }, { key: "status", label: "Result", render: (o: any) => <Badge v={o.status} /> },
          { key: "updated_at", label: "Finished", render: (o: any) => fmtDate(o.updated_at) }]} />
    </div>
  );
}
