import { useSyncExternalStore, type ReactNode } from 'react'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { cn } from '@/lib/utils'

const MOBILE_QUERY = '(max-width: 767px)'

function subscribeViewport(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const mq = window.matchMedia(MOBILE_QUERY)
  mq.addEventListener('change', callback)
  return () => mq.removeEventListener('change', callback)
}

function getViewportSnapshot(): boolean {
  if (typeof window === 'undefined') return false
  return window.matchMedia(MOBILE_QUERY).matches
}

interface ResponsiveSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  children: ReactNode
  footer?: ReactNode
  desktopMaxWidthClass?: string
}

/**
 * Editorial Modern Ledger drawer: renders as a right side sheet on desktop
 * (>= 768px) and a tall rounded bottom drawer on mobile (< 768px).
 */
export function ResponsiveSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  desktopMaxWidthClass = 'md:max-w-[540px]',
}: ResponsiveSheetProps) {
  const isMobile = useSyncExternalStore(
    subscribeViewport,
    getViewportSnapshot,
    () => false,
  )

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isMobile ? 'bottom' : 'right'}
        className={cn(
          'flex flex-col gap-0 border-[#E6E4DD] bg-[#FFFFFF] p-0 text-[#141413] shadow-none',
          isMobile
            ? 'h-[92dvh] max-h-[92dvh] w-full rounded-t-[16px] border-t'
            : cn('h-full w-full border-l sm:max-w-[500px]', desktopMaxWidthClass),
        )}
      >
        {isMobile && (
          <div className="flex justify-center pt-3 pb-1">
            <span className="h-1 w-10 rounded-full bg-[#E6E4DD]" aria-hidden="true" />
          </div>
        )}

        <SheetHeader className="shrink-0 border-b border-[#E6E4DD] px-6 py-4 pr-12 text-left">
          <SheetTitle className="font-serif text-xl font-semibold tracking-tight text-[#141413]">
            {title}
          </SheetTitle>
          {description && (
            <SheetDescription className="text-sm text-[#141413]/60">
              {description}
            </SheetDescription>
          )}
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>

        {footer && (
          <div className="shrink-0 border-t border-[#E6E4DD] bg-[#FAF9F6] px-6 py-4">
            {footer}
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
