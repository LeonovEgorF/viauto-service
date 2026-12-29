import { Suspense } from "react";
import { Gate } from "@/components/chrome";
import { Profile } from "@/components/Profile";

export default function Page() {
  return <Gate need="trained"><Suspense><Profile /></Suspense></Gate>;
}
