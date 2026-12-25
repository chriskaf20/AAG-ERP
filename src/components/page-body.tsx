import { cn } from "@/lib/utils"

/** Zone de contenu d'une page (marges du bloc dashboard-01). */
export function PageBody({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className="@container/main mx-auto flex w-full min-w-0 max-w-[1680px] flex-1 flex-col">
      <div className={cn("flex min-w-0 flex-col gap-5 py-5 md:gap-6 md:py-7", className)}>{children}</div>
    </div>
  )
}

/** Section avec marges horizontales standard */
export function Section({ className, children }: { className?: string; children: React.ReactNode }) {
  return <section className={cn("min-w-0 px-4 sm:px-6 xl:px-8", className)}>{children}</section>
}

