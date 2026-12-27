import { Suspense } from "react";
import RegistrationFlow from "@/components/RegistrationFlow";
import { page, pageContent } from "@/components/styles";

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <main className={page}>
          <section className={pageContent}>
            <p className="my-4">Loading registration…</p>
          </section>
        </main>
      }
    >
      <RegistrationFlow />
    </Suspense>
  );
}
