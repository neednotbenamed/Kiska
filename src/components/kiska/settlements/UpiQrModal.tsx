import { useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  MessageSquareShare,
  UserCog,
} from 'lucide-react'
import { QRCodeCanvas, QRCodeSVG } from 'qrcode.react'
import { toast } from 'sonner'
import {
  buildUpiPaymentLinks,
  classifyUpiHandle,
  formatPaiseToINR,
  resolvePayeeVpa,
  UPI_HANDLE_DIRECTORY,
} from '../../../../shared/math'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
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

const APP_HANDLES = UPI_HANDLE_DIRECTORY.filter((e) => e.category === 'app')
const BANK_HANDLES = UPI_HANDLE_DIRECTORY.filter((e) => e.category === 'bank')
const CUSTOM_OPTION = '__custom__'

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
  const [selectedOption, setSelectedOption] = useState<string>('ybl')
  const [customExtension, setCustomExtension] = useState<string>('')
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null)

  if (!transfer || !toParticipant) return null

  const amountLabel = formatPaiseToINR(transfer.amountPaise)
  const fromName = fromParticipant?.name ?? 'Member'

  const cleanCustomExt = customExtension.trim().replace(/^@+/, '').toLowerCase()
  const isCustomMode = selectedOption === CUSTOM_OPTION
  const customValid =
    cleanCustomExt.length >= 2 &&
    classifyUpiHandle(`9876543210@${cleanCustomExt}`).kind === 'vpa'
  const effectiveExtension = isCustomMode
    ? customValid
      ? cleanCustomExt
      : 'ybl'
    : selectedOption

  const resolved = resolvePayeeVpa(toParticipant, effectiveExtension)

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
          selectedOption={selectedOption}
          customExtension={customExtension}
          isCustomInvalid={isCustomMode && cleanCustomExt.length > 0 && !customValid}
          onSelectOption={setSelectedOption}
          onChangeCustomExtension={setCustomExtension}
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
  selectedOption,
  customExtension,
  isCustomInvalid,
  onSelectOption,
  onChangeCustomExtension,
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
  selectedOption: string
  customExtension: string
  isCustomInvalid: boolean
  onSelectOption: (option: string) => void
  onChangeCustomExtension: (val: string) => void
  amountPaise: number
  amountLabel: string
  qrMode: QrMode
  onChangeMode: (mode: QrMode) => void
  qrCanvasRef: React.RefObject<HTMLCanvasElement | null>
  isMobile: boolean
  onCopy: (value: string, label: string) => Promise<void>
}) {
  const [showRawUri, setShowRawUri] = useState(false)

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
    <div className="flex flex-col gap-3">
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
          size={isMobile ? (resolved.source === 'upi_number' ? 136 : 156) : 180}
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
        <div className="flex flex-col gap-2 px-3 py-2.5 sm:px-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-[#141413]/60">
                UPI ID
              </span>
              {resolved.provider && (
                <span
                  data-testid="upi-provider-badge"
                  className="rounded-[6px] border border-[#E6E4DD] bg-[#FFFFFF] px-1.5 py-0.5 text-[10px] font-semibold text-[#141413]/80"
                >
                  {resolved.provider.label}
                </span>
              )}
            </div>

            {intent === 'receive' && (
              <Button
                type="button"
                variant="outline"
                onClick={() => onCopy(links.payeeAddress, 'UPI ID')}
                className="min-h-[44px] shrink-0 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] px-2.5 text-xs font-semibold text-[#141413] sm:px-3 md:min-h-[34px]"
              >
                <Copy className="mr-1.5 size-3.5" />
                Copy UPI ID
              </Button>
            )}
          </div>

          {resolved.source === 'upi_number' ? (
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  data-testid="upi-modal-vpa"
                  className="font-mono text-xs font-semibold text-[#141413] tabular-nums"
                >
                  {links.payeeAddress}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-[#141413]/60">
                  Handle:
                </span>
                <select
                  aria-label="UPI bank or app handle"
                  data-testid="upi-extension-select"
                  value={selectedOption}
                  onChange={(e) => onSelectOption(e.target.value)}
                  className="h-11 min-w-0 flex-1 rounded-[8px] border border-[#E6E4DD] bg-[#FFFFFF] px-2.5 text-xs font-semibold text-[#141413] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#141413] md:h-9"
                >
                  <optgroup label="UPI Apps">
                    {APP_HANDLES.map((entry) => (
                      <option key={entry.handle} value={entry.handle}>
                        @{entry.handle} — {entry.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Banks">
                    {BANK_HANDLES.map((entry) => (
                      <option key={entry.handle} value={entry.handle}>
                        @{entry.handle} — {entry.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Other">
                    <option value={CUSTOM_OPTION}>Custom @handle…</option>
                  </optgroup>
                </select>
              </div>

              {selectedOption === CUSTOM_OPTION && (
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-xs font-semibold text-[#141413]/70">
                      @
                    </span>
                    <Input
                      aria-label="Custom UPI handle"
                      data-testid="upi-custom-handle-input"
                      value={customExtension}
                      onChange={(e) =>
                        onChangeCustomExtension(
                          e.target.value.replace(/[@\s]/g, ''),
                        )
                      }
                      placeholder="kotak, federal, okaxis"
                      className="h-11 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] font-mono text-xs md:h-9"
                    />
                  </div>
                  {isCustomInvalid && (
                    <p className="text-[11px] font-semibold text-[#C2412D]">
                      Enter 2+ letters/digits for the @handle extension
                    </p>
                  )}
                </div>
              )}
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

        {resolved.source === 'upi_number' ? (
          <div className="flex flex-col gap-2 px-3 py-2.5 sm:px-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="block text-[11px] font-semibold text-[#141413]/60">
                  Or pay directly by phone number
                </span>
                <span className="block truncate font-mono text-xs font-semibold text-[#141413] tabular-nums">
                  {resolved.rawNumber}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onCopy(resolved.rawNumber, 'UPI Number')}
                  className="min-h-[44px] shrink-0 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] px-2.5 text-xs font-semibold text-[#141413] md:min-h-[34px]"
                >
                  <Copy className="mr-1 size-3.5" />
                  Copy Number
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onCopy(links.amountFormatted, amountLabel)}
                  className="min-h-[44px] shrink-0 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] px-2.5 text-xs font-semibold text-[#141413] md:min-h-[34px]"
                >
                  <Copy className="mr-1 size-3.5" />
                  Copy Amount
                </Button>
              </div>
            </div>
            <p className="text-[11px] text-[#141413]/60">
              GPay and PhonePe resolve registered mobile numbers natively when paid by phone number (GPay VPAs usually use a name, not a phone number).
            </p>
          </div>
        ) : (
          intent === 'receive' && (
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
                className="min-h-[44px] shrink-0 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] px-3 text-xs font-semibold text-[#141413] md:min-h-[34px]"
              >
                <Copy className="mr-1.5 size-3.5" />
                Copy Amount
              </Button>
            </div>
          )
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
      ) : resolved.source === 'upi_number' ? (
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
            onClick={handleDownloadQr}
            className="min-h-[44px] rounded-[8px] bg-[#141413] px-3 text-xs font-semibold text-[#FFFFFF] hover:bg-[#141413]/90"
          >
            <Download className="mr-1.5 size-3.5" />
            Download QR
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

      {/* Subtle Raw UPI String Disclosure */}
      <div className="flex flex-col items-center gap-1.5">
        <button
          type="button"
          data-testid="toggle-raw-upi-uri"
          aria-expanded={showRawUri}
          onClick={() => setShowRawUri((prev) => !prev)}
          className="inline-flex min-h-[44px] items-center gap-1 rounded-[8px] px-3 text-xs font-semibold text-[#141413]/60 transition-colors hover:bg-[#F3F1EA] hover:text-[#141413] md:min-h-[30px]"
        >
          <span>{showRawUri ? 'Hide raw UPI string' : 'Show raw UPI string'}</span>
          {showRawUri ? (
            <ChevronUp className="size-3.5" />
          ) : (
            <ChevronDown className="size-3.5" />
          )}
        </button>

        {showRawUri && (
          <code
            data-testid="upi-raw-uri"
            className="w-full break-all rounded-[8px] border border-[#E6E4DD] bg-[#FAF9F6] px-3 py-2 font-mono text-[11px] text-[#141413]"
          >
            {activeUri}
          </code>
        )}
      </div>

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
