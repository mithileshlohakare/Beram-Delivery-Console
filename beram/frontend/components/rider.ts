// Next permitted action for a rider on each status (backend still validates every transition).
export const NEXT_ACTION: Record<string, { label: string; path: (id: number) => string; body?: any; toast: string }> = {
  ASSIGNED: { label: "Accept order", path: (id) => `/rider/orders/${id}/accept`, toast: "Order accepted" },
  ACCEPTED: { label: "Mark picked up", path: (id) => `/rider/orders/${id}/status`, body: { status: "PICKED_UP" }, toast: "Picked up" },
  PICKED_UP: { label: "Start delivery", path: (id) => `/rider/orders/${id}/status`, body: { status: "IN_TRANSIT" }, toast: "In transit" },
  IN_TRANSIT: { label: "Mark delivered", path: (id) => `/rider/orders/${id}/status`, body: { status: "DELIVERED" }, toast: "Delivered 🎉" },
};
