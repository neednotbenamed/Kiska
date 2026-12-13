import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation } from 'convex/react'
import { ArrowLeft, Compass, KeyRound } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '../../convex/_generated/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { recordRecentRoomCode } from '@/hooks/useRecentRooms'
import { saveRoomSessionToken } from '@/hooks/useRoomSession'
import { extractErrorMessage, normalizeRoomKeyInput } from '@/lib/format'

export default function NotFoundPage() {
  const navigate = useNavigate()
  const [roomKey, setRoomKey] = useState('')
  const [startingDemo, setStartingDemo] = useState(false)
  const createDemo = useMutation(api.demo.createArunachalDemoTrip)

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault()
    const clean = normalizeRoomKeyInput(roomKey)
    if (clean.length !== 6) {
      toast.error('Enter a 6-character room key')
      return
    }
    recordRecentRoomCode(clean)
    navigate(`/r/${clean}`)
  }

  const handleExploreDemo = async () => {
    try {
      setStartingDemo(true)
      const res = await createDemo({})
      saveRoomSessionToken(res.code, res.sessionToken)
      recordRecentRoomCode(res.code)
      navigate(`/r/${res.code}`)
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not start demo room'))
    } finally {
      setStartingDemo(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-2xl flex-col justify-center px-4 py-16 sm:px-6">
      <div className="rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] p-8">
        <p className="label-kicker">404 · Page not found</p>
        <h1 className="mt-2 font-serif text-3xl font-semibold text-[#141413]">
          This ledger page does not exist
        </h1>
        <p className="mt-3 max-w-[55ch] text-base text-ink-secondary">
          Check the trip link or enter a 6-character room key to jump directly to your group ledger.
        </p>

        <form onSubmit={handleJoin} className="mt-6 flex flex-col gap-3 sm:flex-row">
          <Input
            value={roomKey}
            onChange={(e) => setRoomKey(normalizeRoomKeyInput(e.target.value))}
            placeholder="K7M4PX"
            aria-label="Room key"
            className="h-11 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] font-mono text-base tracking-widest uppercase tabular-nums"
          />
          <Button
            type="submit"
            className="h-11 shrink-0 rounded-[8px] bg-[#141413] px-5 text-[#FFFFFF] hover:bg-[#141413]/90"
          >
            <KeyRound className="mr-2 size-4" strokeWidth={1.5} />
            Join by Key
          </Button>
        </form>

        <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-[#E6E4DD] pt-6">
          <Link
            to="/"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-[8px] border border-[#E6E4DD] bg-[#FFFFFF] px-4 text-sm font-medium text-[#141413] transition-colors hover:bg-[#F3F1EA]"
          >
            <ArrowLeft className="size-4" strokeWidth={1.5} />
            Back to Home
          </Link>
          <Button
            type="button"
            variant="outline"
            disabled={startingDemo}
            onClick={handleExploreDemo}
            className="min-h-[44px] rounded-[8px] border-[#E6E4DD] bg-[#F3F1EA] px-4 text-sm font-medium text-[#141413] hover:bg-[#E6E4DD]/60"
          >
            <Compass className="mr-2 size-4" strokeWidth={1.5} />
            {startingDemo ? 'Starting demo...' : 'Explore interactive demo'}
          </Button>
        </div>
      </div>
    </main>
  )
}
