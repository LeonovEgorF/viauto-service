import { Suspense } from "react";
import { Gate } from "@/components/chrome";
import { Storage } from "@/components/Storage";

export default function Page() {
  return <Gate need="trained"><Suspense><Storage /></Suspense></Gate>;
}
