import { AssessmentForm } from "@/components/AssessmentForm";

export default function HomePage() {
  const showRecipientField =
    process.env.NEXT_PUBLIC_SHOW_RECIPIENT_FIELD !== "false";

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-4 py-10 sm:px-6 sm:py-14">
      <header className="mb-8 text-center sm:mb-10">
        <h1 className="text-3xl font-bold tracking-tight text-white sm:text-[34px]">
          Fire Risk Assessment
        </h1>
        <p className="mt-2.5 text-[15px] text-[#9ca3af]">
          Complete all fields to generate your report
        </p>
      </header>

      <AssessmentForm showRecipientField={showRecipientField} />

      <footer className="mt-8 text-center text-xs text-zinc-500">
        Photos are automatically compressed in your browser before direct cloud upload.
      </footer>
    </main>
  );
}
