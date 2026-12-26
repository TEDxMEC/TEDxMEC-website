import RegistrationFlow from "@/components/RegistrationFlow";
import { Suspense } from "react";

export default function RegisterPage() {
  return <Suspense fallback={<main className="portal-page"><section className="portal-content"><p>Loading registration…</p></section></main>}><RegistrationFlow /></Suspense>;
}
