import type { CSSProperties } from 'react'
import { Toaster as Sonner, type ToasterProps } from 'sonner'
import {
  CircleCheckIcon,
  InfoIcon,
  TriangleAlertIcon,
  OctagonXIcon,
  Loader2Icon,
} from 'lucide-react'

function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="light"
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-4 text-[#0F6E4A]" />,
        info: <InfoIcon className="size-4 text-[#141413]" />,
        warning: <TriangleAlertIcon className="size-4 text-[#B45309]" />,
        error: <OctagonXIcon className="size-4 text-[#C2412D]" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          '--normal-bg': 'var(--popover)',
          '--normal-text': 'var(--popover-foreground)',
          '--normal-border': 'var(--border)',
          '--border-radius': '8px',
        } as CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
