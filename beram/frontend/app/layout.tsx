import "./globals.css";
import { ToastProvider } from "@/components/ui";

export const metadata = { title: "BERAM Delivery Console" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body><ToastProvider>{children}</ToastProvider></body></html>;
}
