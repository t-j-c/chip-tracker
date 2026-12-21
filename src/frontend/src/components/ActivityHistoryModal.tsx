import { useEffect, useState, useRef } from 'react'
import { formatActivityEntry } from '@/lib/activityFormat'
import { cn } from '@/lib/utils'
import type { ActivityEntry } from '@/types/game'
import { DialogShell } from './DialogShell'

interface ActivityHistoryModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  roomCode: string
  fallbackEntries: ActivityEntry[]
}

interface GroupedEntries {
  handNumber: number
  entries: ActivityEntry[]
}

const DOT_BY_ACTION: Record<string, string> = {
  Fold: 'bg-tomato',
  Check: 'bg-teal',
  Call: 'bg-royal',
  Bet: 'bg-mustard',
  Raise: 'bg-mustard',
  AllIn: 'bg-grape',
}

function dotClass(entry: ActivityEntry): string {
  if (entry.entryType === 'PlayerAction' && entry.action) return DOT_BY_ACTION[entry.action] ?? 'bg-card'
  if (entry.entryType === 'PotWon') return 'bg-mustard'
  return 'bg-card'
}

/** Entries requested per page; ~6 hands. Older pages load on demand. */
const ACTIVITY_PAGE_SIZE = 100
/** Newest first, so the first page is always the most recent activity. */
const ACTIVITY_SORT = 'sequence:desc'

interface ActivityPage {
  entries: ActivityEntry[]
  total: number
}

async function fetchActivityPage(roomCode: string, offset: number): Promise<ActivityPage> {
  const apiUrl = import.meta.env.VITE_API_URL ?? ''
  const res = await fetch(
    `${apiUrl}/api/rooms/${roomCode}/activity?sort=${ACTIVITY_SORT}&limit=${ACTIVITY_PAGE_SIZE}&offset=${offset}`,
  )
  if (!res.ok) throw new Error(`Activity request failed (${res.status})`)
  const data = await res.json()
  return { entries: data.entries || [], total: data.total ?? 0 }
}

/** Merges pages into one list, ascending by sequence, without duplicates (new entries can shift offsets between pages). */
function mergeEntries(existing: ActivityEntry[], incoming: ActivityEntry[]): ActivityEntry[] {
  const bySequence = new Map<number, ActivityEntry>()
  for (const entry of existing) bySequence.set(entry.sequence, entry)
  for (const entry of incoming) bySequence.set(entry.sequence, entry)
  return Array.from(bySequence.values()).sort((a, b) => a.sequence - b.sequence)
}

export function ActivityHistoryModal({
  open,
  onOpenChange,
  roomCode,
  fallbackEntries,
}: ActivityHistoryModalProps) {
  const [entries, setEntries] = useState<ActivityEntry[]>(fallbackEntries)
  const [loading, setLoading] = useState(false)
  const [total, setTotal] = useState(0)
  const [nextOffset, setNextOffset] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [loadMoreError, setLoadMoreError] = useState(false)
  const fallbackEntriesRef = useRef(fallbackEntries)
  // Bumped whenever the modal closes or the room changes so late responses are ignored.
  const generationRef = useRef(0)

  useEffect(() => {
    fallbackEntriesRef.current = fallbackEntries
  }, [fallbackEntries])

  useEffect(() => {
    if (!open) {
      return
    }

    const generation = ++generationRef.current
    setLoading(true)
    setLoadMoreError(false)
    setLoadingMore(false)
    fetchActivityPage(roomCode, 0)
      .then((page) => {
        if (generation !== generationRef.current) return
        setEntries(mergeEntries([], page.entries))
        setTotal(page.total)
        setNextOffset(page.entries.length)
      })
      .catch(() => {
        if (generation !== generationRef.current) return
        setEntries(fallbackEntriesRef.current)
        setTotal(0)
        setNextOffset(0)
      })
      .finally(() => {
        if (generation !== generationRef.current) return
        setLoading(false)
      })

    return () => {
      generationRef.current++
    }
  }, [open, roomCode])

  const hasMore = nextOffset < total

  function loadOlder() {
    const generation = generationRef.current
    setLoadingMore(true)
    setLoadMoreError(false)
    fetchActivityPage(roomCode, nextOffset)
      .then((page) => {
        if (generation !== generationRef.current) return
        setEntries((prev) => mergeEntries(prev, page.entries))
        setTotal(page.total)
        // An empty page means nothing older is left; stop offering the button.
        setNextOffset((prev) => (page.entries.length === 0 ? page.total : prev + page.entries.length))
      })
      .catch(() => {
        if (generation !== generationRef.current) return
        setLoadMoreError(true)
      })
      .finally(() => {
        if (generation !== generationRef.current) return
        setLoadingMore(false)
      })
  }

  const grouped: GroupedEntries[] = []
  const handMap = new Map<number, ActivityEntry[]>()

  for (const entry of entries) {
    const handNum = entry.handNumber ?? 0
    if (!handMap.has(handNum)) {
      handMap.set(handNum, [])
    }
    handMap.get(handNum)!.push(entry)
  }

  Array.from(handMap.entries())
    .sort(([a], [b]) => b - a)
    .forEach(([handNumber, handEntries]) => {
      grouped.push({
        handNumber,
        entries: handEntries.reverse(),
      })
    })

  return (
    <DialogShell
      open={open}
      onOpenChange={onOpenChange}
      title="Activity History"
      testId="activity-history-modal"
      sizeClass="max-w-lg"
      closeLabel="Close activity history"
    >
      {loading && (
        <div className="py-4 text-center font-display text-ink-soft">
          Loading activity history...
        </div>
      )}

      {!loading && entries.length === 0 && (
        <div className="py-4 text-center text-ink-soft">
          No activity history yet.
        </div>
      )}

      {!loading && entries.length > 0 && (
        <div className="space-y-3">
          {grouped.map(({ handNumber, entries: handEntries }) => (
            <section key={handNumber} className="rounded-xl border-[3px] border-ink bg-paper p-3 shadow-hard-sm">
              <h3 className="mb-2 inline-block rounded-full border-2 border-ink bg-ink px-2.5 font-display text-sm uppercase tracking-wider text-paper">
                Hand {handNumber}
              </h3>
              <ol className="space-y-1">
                {handEntries.map((entry, idx) => (
                  <li
                    key={idx}
                    data-testid={`activity-entry-${handNumber}-${idx}`}
                    className={cn('flex items-start gap-2 text-sm text-ink', entry.isUndone && 'line-through opacity-50')}
                  >
                    <span aria-hidden="true" className={cn('mt-1 h-3 w-3 shrink-0 rounded-full border-2 border-ink', dotClass(entry))} />
                    {formatActivityEntry(entry)}
                  </li>
                ))}
              </ol>
            </section>
          ))}
          {loadMoreError && (
            <p role="alert" className="text-center text-sm text-tomato">
              Couldn&apos;t load older hands — try again.
            </p>
          )}
          {hasMore && (
            <button
              type="button"
              data-testid="load-older-hands"
              onClick={loadOlder}
              disabled={loadingMore}
              className="retro-btn min-h-11 w-full bg-mustard px-3 text-sm uppercase text-ink"
            >
              {loadingMore ? 'Loading…' : 'Load older hands'}
            </button>
          )}
        </div>
      )}
    </DialogShell>
  )
}
