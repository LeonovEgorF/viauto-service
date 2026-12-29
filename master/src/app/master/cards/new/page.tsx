import { Suspense } from "react";
import { Gate } from "@/components/chrome";
import { NewCard } from "@/components/NewCard";

export default function Page() {
  return <Gate need="trained"><Suspense><NewCard /></Suspense></Gate>;
}
