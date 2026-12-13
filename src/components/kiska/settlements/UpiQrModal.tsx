import { useRef, useState } from 'react'
import {
  Copy,
  Download,
  MessageSquareShare,
  UserCog,
} from 'lucide-react'
import { QRCodeCanvas, QRCodeSVG } from 'qrcode.react'
import { toast } from 'sonner'
import {
  buildUpiPaymentLinks,
  formatPaiseToINR,
  resolvePayeeVpa,
  UPI_EXTENSIONS,
  type UpiExtension,
} from '../../../../shared/math'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { useIsMobileViewport } from '@/hooks/useIsMobileViewport'
import { buildRoomShareUrl, copyTextToClipboard } from '@/lib/clipboard'
import type { WorkspaceParticipant, WorkspaceTransfer } from '@/lib/types'
import { cn } from '@/lib/utils'

export type UpiModalIntent = 'pay' | 'receive'
type QrMode = 'universal' | 'fixed'

interface UpiQrModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  intent: UpiModalIntent
  tripName: string
  tripCode: string
  transfer: WorkspaceTransfer | null
  fromParticipant: WorkspaceParticipant | null
  toParticipant: WorkspaceParticipant | null
  onOpenManageFriends: () => void
}

function downloadLabeledQrPng(params: {
  sourceCanvas: HTMLCanvasElement
  recipientName: string
  upiId: string
  amountLabel: string
  modeLabel: string
}): boolean {
  const width = 560
  const height = 680
  const out = document.createElement('canvas')
  out.width = width
  out.height = height
  const ctx = out.getContext('2d')
  if (!ctx) return false

  ctx.fillStyle = '#FAF9F6'
  ctx.fillRect(0, 0, width, height)

  ctx.fillStyle = '#FFFFFF'
  ctx.strokeStyle = '#E6E4DD'
  ctx.lineWidth = 2
  ctx.fillRect(28, 28, width - 56, height - 56)
  ctx.strokeRect(28, 28, width - 56, height - 56)

  ctx.textAlign = 'center'
  ctx.fillStyle = '#6B6A66'
  ctx.font = '600 13px "IBM Plex Sans", system-ui, sans-serif'
  ctx.fillText('KISKA · UPI SETTLEMENT', width / 2, 74)

  ctx.fillStyle = '#141413'
  ctx.font = '700 28px "IBM Plex Serif", Georgia, serif'
  ctx.fillText(`Pay ${params.recipientName}`, width / 2, 114)

  ctx.font = '700 30px "IBM Plex Serif", Georgia, serif'
  ctx.fillText(params.amountLabel, width / 2, 156)

  const qrDrawSize = 320
  const qrX = (width - qrDrawSize) / 2
  const qrY = 188
  ctx.drawImage(params.sourceCanvas, qrX, qrY, qrDrawSize, qrDrawSize)

  ctx.fillStyle = '#141413'
  ctx.font = '600 18px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.fillText(params.upiId, width / 2, 548)

  ctx.fillStyle = '#6B6A66'
  ctx.font = '400 14px "IBM Plex Sans", system-ui, sans-serif'
  ctx.fillText(params.modeLabel, width / 2, 582)

  const slug = params.recipientName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  const link = document.createElement('a')
  link.href = out.toDataURL('image/png')
  link.download = `kiska-upi-${slug || 'settlement'}.png`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  return true
}

export function UpiQrModal(props: UpiQrModalProps) {
  const isMobile = useIsMobileViewport()
  if (!props.open || !props.transfer || !props.toParticipant) return null

  const resetKey = `${props.intent}-${props.transfer.fromParticipantId}-${props.transfer.toParticipantId}-${String(props.transfer.amountPaise)}`
  const fromName = props.fromParticipant?.name ?? 'Member'
  const toName = props.toParticipant.name

  const headerTitle =
    props.intent === 'receive' ? `Receive from ${fromName}` : `Pay ${toName}`
  const headerDescription =
    props.intent === 'receive'
      ? `${fromName} → You · Let ${fromName} scan your QR or share a request`
      : `You → ${toName}`

  if (isMobile) {
    return (
      <Sheet open={props.open} onOpenChange={props.onOpenChange}>
        <SheetContent
          side="bottom"
          className="flex max-h-[92dvh] w-full flex-col gap-0 rounded-t-[16px] border-t border-[#E6E4DD] bg-[#FFFFFF] p-0 text-[#141413] shadow-none"
        >
          <div className="flex justify-center pt-3 pb-1">
            <span
              className="h-1 w-10 rounded-full bg-[#E6E4DD]"
              aria-hidden="true"
            />
          </div>
          <SheetHeader className="shrink-0 border-b border-[#E6E4DD] px-5 py-3 pr-12 text-left sm:px-6 sm:py-4">
            <SheetTitle className="font-serif text-xl font-bold text-[#141413]">
              {headerTitle}
            </SheetTitle>
            <SheetDescription className="text-xs font-semibold text-[#141413]/60">
              {headerDescription}
            </SheetDescription>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
            <UpiQrModalBody key={resetKey} isMobile={true} {...props} />
          </div>
        </SheetContent>
      </Sheet>
    )
  }

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] p-6 text-[#141413] shadow-none ring-0 sm:max-w-[460px]">
        <DialogHeader className="border-b border-[#E6E4DD] pb-4 pr-10 text-left">
          <DialogTitle className="font-serif text-xl font-bold text-[#141413]">
            {headerTitle}
          </DialogTitle>
          <DialogDescription className="text-xs font-semibold text-[#141413]/60">
            {headerDescription}
          </DialogDescription>
        </DialogHeader>
        <UpiQrModalBody key={resetKey} isMobile={false} {...props} />
      </DialogContent>
    </Dialog>
  )
}

function UpiQrModalBody({
  onOpenChange,
  intent,
  tripName,
  tripCode,
  transfer,
  fromParticipant,
  toParticipant,
  onOpenManageFriends,
  isMobile,
}: UpiQrModalProps & { isMobile: boolean }) {
  const [qrMode, setQrMode] = useState<QrMode>('universal')
  const [extension, setExtension] = useState<UpiExtension>('upi')
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null)

  if (!transfer || !toParticipant) return null

  const amountLabel = formatPaiseToINR(transfer.amountPaise)
  const resolved = resolvePayeeVpa(toParticipant, extension)
  const fromName = fromParticipant?.name ?? 'Member'

  const handleCopy = async (value: string, label: string) => {
    const ok = await copyTextToClipboard(value)
    if (ok) {
      toast.success(`Copied ${label}`)
    } else {
      toast.error('Clipboard copy unavailable')
    }
  }

  const handleOpenManageFriends = () => {
    onOpenChange(false)
    onOpenManageFriends()
  }

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <div className="flex items-baseline justify-between rounded-[12px] border border-[#E6E4DD] bg-[#FAF9F6] px-4 py-2.5">
        <span className="label-kicker">Settlement Amount</span>
        <span
          data-testid="upi-modal-amount"
          className={cn(
            'font-serif text-xl font-bold tabular-nums sm:text-2xl',
            intent === 'receive' ? 'text-[#0F6E4A]' : 'text-[#141413]',
          )}
        >
          {amountLabel}
        </span>
      </div>

      {resolved ? (
        <QrPaymentSection
          intent={intent}
          tripName={tripName}
          tripCode={tripCode}
          payerName={fromName}
          recipientName={toParticipant.name}
          resolved={resolved}
          extension={extension}
          onChangeExtension={setExtension}
          amountPaise={transfer.amountPaise}
          amountLabel={amountLabel}
          qrMode={qrMode}
          onChangeMode={setQrMode}
          qrCanvasRef={qrCanvasRef}
          isMobile={isMobile}
          onCopy={handleCopy}
        />
      ) : (
        <MissingUpiSection
          intent={intent}
          recipientName={toParticipant.name}
          tripName={tripName}
          tripCode={tripCode}
          amountLabel={amountLabel}
          onCopy={handleCopy}
          onOpenManageFriends={handleOpenManageFriends}
        />
      )}
    </div>
  )
}

function QrPaymentSection({
  intent,
  tripName,
  tripCode,
  payerName,
  recipientName,
  resolved,
  extension,
  onChangeExtension,
  amountPaise,
  amountLabel,
  qrMode,
  onChangeMode,
  qrCanvasRef,
  isMobile,
  onCopy,
}: {
  intent: UpiModalIntent
  tripName: string
  tripCode: string
  payerName: string
  recipientName: string
  resolved: NonNullable<ReturnType<typeof resolvePayeeVpa>>
  extension: UpiExtension
  onChangeExtension: (ext: UpiExtension) => void
  amountPaise: number
  amountLabel: string
  qrMode: QrMode
  onChangeMode: (mode: QrMode) => void
  qrCanvasRef: React.RefObject<HTMLCanvasElement | null>
  isMobile: boolean
  onCopy: (value: string, label: string) => Promise<void>
}) {
  const links = buildUpiPaymentLinks({
    vpa: resolved.vpa,
    payeeName: recipientName,
    amountPaise,
    note: 'Kiska Settlement',
  })

  const activeUri =
    qrMode === 'universal' ? links.universalUri : links.fixedAmountUri

  const handleDownloadQr = () => {
    const canvas = qrCanvasRef.current
    if (!canvas) {
      toast.error('QR image is not ready yet')
      return
    }
    const ok = downloadLabeledQrPng({
      sourceCanvas: canvas,
      recipientName,
      upiId: links.payeeAddress,
      amountLabel,
      modeLabel:
        qrMode === 'universal' ? 'Universal QR' : 'Pre-filled Amount QR',
    })
    if (ok) {
      toast.success('Downloaded QR PNG')
    } else {
      toast.error('Could not generate QR PNG')
    }
  }

  const shareUrl = buildRoomShareUrl(tripCode)
  const receiveRequestText = `Hi ${payerName}, please settle ${amountLabel} for ${tripName} via UPI (${links.payeeAddress}).\n${shareUrl}`

  return (
    <div className="flex flex-col gap-3 sm:gap-3.5">
      <div
        role="group"
        aria-label="UPI QR mode"
        className="grid grid-cols-2 rounded-[8px] border border-[#E6E4DD] bg-[#F3F1EA] p-1"
      >
        <button
          type="button"
          aria-pressed={qrMode === 'universal'}
          onClick={() => onChangeMode('universal')}
          className={cn(
            'min-h-[44px] whitespace-nowrap rounded-[6px] px-2 text-xs font-semibold transition-colors md:min-h-[36px]',
            qrMode === 'universal'
              ? 'border border-[#E6E4DD] bg-[#FFFFFF] text-[#141413]'
              : 'text-[#141413]/70 hover:text-[#141413]',
          )}
        >
          Universal QR
        </button>
        <button
          type="button"
          aria-pressed={qrMode === 'fixed'}
          onClick={() => onChangeMode('fixed')}
          className={cn(
            'min-h-[44px] whitespace-nowrap rounded-[6px] px-2 text-xs font-semibold transition-colors md:min-h-[36px]',
            qrMode === 'fixed'
              ? 'border border-[#E6E4DD] bg-[#FFFFFF] text-[#141413]'
              : 'text-[#141413]/70 hover:text-[#141413]',
          )}
        >
          Pre-filled Amount QR
        </button>
      </div>

      <div
        data-testid="upi-qr-container"
        data-qr-mode={qrMode}
        data-qr-value={activeUri}
        className="mx-auto flex flex-col items-center rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] p-3.5 sm:p-4"
      >
        <QRCodeSVG
          value={activeUri}
          size={isMobile ? (resolved.source === 'upi_number' ? 140 : 160) : 184}
          level="M"
          bgColor="#FFFFFF"
          fgColor="#141413"
          marginSize={2}
          title={`UPI QR code to pay ${recipientName}`}
        />
        <QRCodeCanvas
          ref={qrCanvasRef}
          value={activeUri}
          size={360}
          level="M"
          bgColor="#FFFFFF"
          fgColor="#141413"
          marginSize={2}
          className="hidden"
          aria-hidden="true"
        />
      </div>

      {/* Payee Details Card */}
      <div className="divide-y divide-[#E6E4DD] rounded-[12px] border border-[#E6E4DD] bg-[#FAF9F6]">
        <div className="flex items-center justify-between gap-2 px-3 py-2 sm:px-3.5 sm:py-2.5">
          <div className="min-w-0">
            <span className="block text-[11px] font-semibold text-[#141413]/60">
              UPI ID
            </span>
            {resolved.source === 'upi_number' ? (
              <div className="mt-0.5 flex items-center gap-0.5">
                <span
                  data-testid="upi-modal-vpa"
                  className="font-mono text-[11px] font-semibold text-[#141413] tabular-nums sm:text-xs"
                >
                  {resolved.rawNumber}@
                </span>
                <select
                  aria-label="UPI bank extension"
                  data-testid="upi-extension-select"
                  value={extension}
                  onChange={(e) =>
                    onChangeExtension(e.target.value as UpiExtension)
                  }
                  className="h-11 max-w-[106px] rounded-[6px] border border-[#E6E4DD] bg-[#FFFFFF] px-1.5 font-mono text-[11px] font-semibold text-[#141413] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#141413] sm:max-w-none sm:px-2 sm:text-xs md:h-8"
                >
                  {UPI_EXTENSIONS.map((ext) => (
                    <option key={ext} value={ext}>
                      {ext}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <span
                data-testid="upi-modal-vpa"
                className="block truncate font-mono text-xs font-semibold text-[#141413]"
              >
                {links.payeeAddress}
              </span>
            )}
          </div>

          {intent === 'receive' && (
            <Button
              type="button"
              variant="outline"
              onClick={() => onCopy(links.payeeAddress, 'UPI ID')}
              className="min-h-[44px] shrink-0 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] px-2.5 text-xs font-semibold text-[#141413] sm:px-3 md:min-h-[36px]"
            >
              <Copy className="mr-1.5 size-3.5" />
              Copy UPI ID
            </Button>
          )}
        </div>

        {resolved.source === 'upi_number' && (
          <div className="flex items-center justify-between gap-2 px-3.5 py-2">
            <div className="min-w-0">
              <span className="block text-[11px] font-semibold text-[#141413]/60">
                UPI Number
              </span>
              <span className="block truncate font-mono text-xs font-semibold text-[#141413] tabular-nums">
                {resolved.rawNumber}
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => onCopy(resolved.rawNumber, 'UPI Number')}
              className="min-h-[44px] shrink-0 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] px-3 text-xs font-semibold text-[#141413] md:min-h-[36px]"
            >
              <Copy className="mr-1.5 size-3.5" />
              Copy Number
            </Button>
          </div>
        )}

        {intent === 'receive' && (
          <div className="flex items-center justify-between gap-2 px-3.5 py-2">
            <div>
              <span className="block text-[11px] font-semibold text-[#141413]/60">
                Amount
              </span>
              <span className="block text-sm font-semibold text-[#141413] tabular-nums">
                {amountLabel}
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => onCopy(links.amountFormatted, amountLabel)}
              className="min-h-[44px] shrink-0 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] px-3 text-xs font-semibold text-[#141413] md:min-h-[36px]"
            >
              <Copy className="mr-1.5 size-3.5" />
              Copy Amount
            </Button>
          </div>
        )}
      </div>

      {/* Bottom Action Bar */}
      {intent === 'receive' ? (
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleDownloadQr}
            className="min-h-[44px] rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] px-3 text-xs font-semibold text-[#141413] hover:bg-[#F3F1EA]"
          >
            <Download className="mr-1.5 size-3.5" />
            Download QR
          </Button>
          <Button
            type="button"
            onClick={() => onCopy(receiveRequestText, 'payment request')}
            className="min-h-[44px] rounded-[8px] bg-[#141413] px-3 text-xs font-semibold text-[#FFFFFF] hover:bg-[#141413]/90"
          >
            <MessageSquareShare className="mr-1.5 size-3.5" />
            Copy Request
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onCopy(links.payeeAddress, 'UPI ID')}
              className="min-h-[44px] rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] px-3 text-xs font-semibold text-[#141413] hover:bg-[#F3F1EA]"
            >
              <Copy className="mr-1.5 size-3.5" />
              Copy UPI ID
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => onCopy(links.amountFormatted, amountLabel)}
              className="min-h-[44px] rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] px-3 text-xs font-semibold text-[#141413] hover:bg-[#F3F1EA]"
            >
              <Copy className="mr-1.5 size-3.5" />
              Copy Amount
            </Button>
          </div>
          <Button
            type="button"
            onClick={handleDownloadQr}
            className="min-h-[44px] w-full rounded-[8px] bg-[#141413] px-3 text-xs font-semibold text-[#FFFFFF] hover:bg-[#141413]/90"
          >
            <Download className="mr-1.5 size-3.5" />
            Download QR
          </Button>
        </div>
      )}

      <p className="text-center text-xs text-[#141413]/60">
        Scan with any UPI app camera, or copy the UPI ID &amp; amount to pay directly on this phone.
      </p>
    </div>
  )
}

function MissingUpiSection({
  intent,
  recipientName,
  tripName,
  tripCode,
  amountLabel,
  onCopy,
  onOpenManageFriends,
}: {
  intent: UpiModalIntent
  recipientName: string
  tripName: string
  tripCode: string
  amountLabel: string
  onCopy: (value: string, label: string) => Promise<void>
  onOpenManageFriends: () => void
}) {
  const shareUrl = buildRoomShareUrl(tripCode)
  const whatsappRequest = `Hi ${recipientName}, I'm ready to settle ${amountLabel} for ${tripName}. Could you share your UPI ID or add it in Kiska?\n${shareUrl}`

  return (
    <div
      data-testid="upi-missing-card"
      className="flex flex-col gap-4 rounded-[12px] border border-[#E6E4DD] bg-[#FAF9F6] p-5"
    >
      <div>
        <h3 className="font-serif text-base font-semibold text-[#141413]">
          {intent === 'receive'
            ? 'Add your UPI ID to show a receive QR'
            : `No UPI details saved for ${recipientName}`}
        </h3>
        <p className="mt-1 text-xs text-[#141413]/65">
          {intent === 'receive'
            ? 'Save your UPI ID or 10-digit UPI Number in Manage Friends so group members can scan and pay you directly.'
            : `Ask ${recipientName} for their UPI ID or nudge them to add it to this room.`}
        </p>
      </div>

      {intent === 'receive' ? (
        <Button
          type="button"
          onClick={onOpenManageFriends}
          className="min-h-[44px] w-full rounded-[8px] bg-[#141413] text-xs font-semibold text-[#FFFFFF] hover:bg-[#141413]/90"
        >
          <UserCog className="mr-1.5 size-3.5" />
          Add My UPI ID
        </Button>
      ) : (
        <Button
          type="button"
          onClick={() => onCopy(whatsappRequest, 'payment request')}
          className="min-h-[44px] w-full rounded-[8px] bg-[#141413] text-xs font-semibold text-[#FFFFFF] hover:bg-[#141413]/90"
        >
          <MessageSquareShare className="mr-1.5 size-3.5" />
          Copy Payment Request
        </Button>
      )}
    </div>
  )
}
