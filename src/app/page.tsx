import { AssessmentForm } from "@/components/AssessmentForm";

export default function HomePage() {
  const showRecipientField =
    process.env.NEXT_PUBLIC_SHOW_RECIPIENT_FIELD !== "false";

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col py-[max(2rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))] pl-[max(0.875rem,env(safe-area-inset-left))] pr-[max(0.875rem,env(safe-area-inset-right))] sm:pl-[max(1.5rem,env(safe-area-inset-left))] sm:pr-[max(1.5rem,env(safe-area-inset-right))] sm:py-12 lg:py-14">
      <header className="mb-7 text-center sm:mb-10">
        <h1 className="text-[clamp(1.625rem,5vw,2.125rem)] font-bold leading-tight tracking-tight text-white">
          Fire Risk Assessment
        </h1>
        <p className="mt-2 text-sm text-[#9ca3af] sm:mt-2.5 sm:text-[15px]">
          Complete all fields to generate your report
        </p>
      </header>

      <AssessmentForm showRecipientField={showRecipientField} />

      <footer className="mt-8 px-2 text-center text-xs leading-relaxed text-zinc-500">
        Photos are automatically compressed in your browser before direct cloud upload.
      </footer>
    </main>
  );
}
