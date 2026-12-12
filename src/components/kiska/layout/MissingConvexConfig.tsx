export function MissingConvexConfig() {
  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-[#FAF9F6] px-6 py-16 text-[#141413]">
      <div className="w-full max-w-md rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] p-8">
        <p className="label-kicker mb-2">Configuration Required</p>
        <h1 className="font-serif text-2xl font-semibold text-[#141413]">
          Convex URL Missing
        </h1>
        <p className="mt-3 text-sm text-[#141413]/85">
          Set{' '}
          <code className="rounded bg-[#F3F1EA] px-1.5 py-0.5 font-mono text-xs">
            VITE_CONVEX_URL
          </code>{' '}
          in your environment to connect Kiska to your reactive ledger backend.
        </p>
      </div>
    </main>
  )
}
