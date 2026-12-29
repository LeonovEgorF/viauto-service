import { Suspense } from "react";
import { Gate } from "@/components/chrome";
import { CardView } from "@/components/CardView";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Gate><Suspense><CardView key={id} id={Number(id)} /></Suspense></Gate>;
}
