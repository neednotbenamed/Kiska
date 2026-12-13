import type { CSSProperties } from 'react'
import { Toaster as Sonner, type ToasterProps } from 'sonner'
import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from 'lucide-react'
import { useIsMobileViewport } from '@/hooks/useIsMobileViewport'

function Toaster(props: ToasterProps) {
  const isMobile = useIsMobileViewport()

  return (
    <Sonner
      theme="light"
      position={isMobile ? 'bottom-center' : 'bottom-right'}
      duration={1500}
      visibleToasts={2}
      offset={{ bottom: 20, right: 20 }}
      mobileOffset={{ bottom: 76 }}
      className="toaster group"
      toastOptions={{
        className:
          'border border-[#E6E4DD] bg-[#FFFFFF] text-[#141413] text-xs font-medium shadow-[0_4px_16px_rgba(20,20,19,0.08)]',
      }}
      icons={{
        success: (
          <CircleCheckIcon className="size-4 text-[#0F6E4A]" strokeWidth={1.5} />
        ),
        info: <InfoIcon className="size-4 text-[#141413]" strokeWidth={1.5} />,
        warning: (
          <TriangleAlertIcon
            className="size-4 text-[#B45309]"
            strokeWidth={1.5}
          />
        ),
        error: (
          <OctagonXIcon className="size-4 text-[#C2412D]" strokeWidth={1.5} />
        ),
        loading: (
          <Loader2Icon className="size-4 animate-spin" strokeWidth={1.5} />
        ),
      }}
      style={
        {
          '--normal-bg': '#FFFFFF',
          '--normal-text': '#141413',
          '--normal-border': '#E6E4DD',
          '--border-radius': '8px',
        } as CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
