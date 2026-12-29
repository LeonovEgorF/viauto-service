import { Suspense } from "react";
import { Gate } from "@/components/chrome";
import { Day } from "@/components/Day";

export default function Page() {
  return <Gate need="trained"><Suspense><Day /></Suspense></Gate>;
}
