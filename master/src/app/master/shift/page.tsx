import { Suspense } from "react";
import { Gate } from "@/components/chrome";
import { Shift } from "@/components/Shift";

export default function Page() {
  return <Gate need="any"><Suspense><Shift /></Suspense></Gate>;
}
