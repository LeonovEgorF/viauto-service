import { StoreProvider } from "@/components/store";
import { Toast } from "@/components/chrome";
export default function MasterLayout({ children }: { children: React.ReactNode }) {
  return <StoreProvider>{children}<Toast /></StoreProvider>;
}
