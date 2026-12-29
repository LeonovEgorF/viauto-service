import { Suspense } from "react";
import { Gate } from "@/components/chrome";
import { Onboarding } from "@/components/Onboarding";

export default function Page() {
  return <Gate need="any"><Suspense><Onboarding /></Suspense></Gate>;
}
