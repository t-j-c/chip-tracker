import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ActivityHistoryModal } from './ActivityHistoryModal'

const URL_PAGE_0 = '/api/rooms/TEST1/activity?sort=sequence:desc&limit=100&offset=0'

/** A server-style page: newest first. Pass entries in any order. */
function serverPage(entries: Record<string, unknown>[], total = entries.length) {
  const sorted = [...entries].sort((a, b) => (b.sequence as number) - (a.sequence as number))
  return new Response(JSON.stringify({ entries: sorted, total }))
}

function entry(sequence: number, handNumber: number, extra: Record<string, unknown> = {}) {
  return { sequence, entryType: 'HandStarted', amount: 0, stateVersion: 1, isUndone: false, handNumber, ...extra }
}

function renderModal(props: Partial<React.ComponentProps<typeof ActivityHistoryModal>> = {}) {
  return render(
    <ActivityHistoryModal open={true} onOpenChange={vi.fn()} roomCode="TEST1" fallbackEntries={[]} {...props} />,
  )
}

describe('ActivityHistoryModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // Reset fetch mock before each test
    global.fetch = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ entries: [] })))
    )
  })

  it('renders dialog with title when open', async () => {
    render(
      <ActivityHistoryModal
        open={true}
        onOpenChange={vi.fn()}
        roomCode="TEST1"
        fallbackEntries={[]}
      />
    )
    await waitFor(() => {
      expect(screen.getByText('Activity History')).toBeInTheDocument()
    })
  })

  it('does not show dialog content when open is false', () => {
    const { queryByText } = render(
      <ActivityHistoryModal
        open={false}
        onOpenChange={vi.fn()}
        roomCode="TEST1"
        fallbackEntries={[]}
      />
    )
    // When closed, Radix Dialog doesn't render the content
    expect(queryByText('Activity History')).not.toBeInTheDocument()
  })

  it('fetches activity from endpoint when open', async () => {
    const mockFetch = vi.mocked(global.fetch)
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          entries: [
            {
              sequence: 1,
              entryType: 'PlayerAction',
              playerName: 'Alice',
              action: 'Bet',
              amount: 100,
              phase: 'Flop',
              stateVersion: 1,
              isUndone: false,
              playerId: 'p1',
              handNumber: 1,
            },
          ],
        })
      )
    )

    render(
      <ActivityHistoryModal
        open={true}
        onOpenChange={vi.fn()}
        roomCode="TEST1"
        fallbackEntries={[]}
      />
    )

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(URL_PAGE_0)
    })
  })

  it('uses fallback entries on fetch error', async () => {
    const mockFetch = vi.mocked(global.fetch)
    mockFetch.mockRejectedValueOnce(new Error('Network error'))

    const fallbackEntries = [
      {
        sequence: 1,
        entryType: 'PlayerAction' as const,
        playerName: 'Bob',
        action: 'Fold' as const,
        amount: 0,
        phase: 'Turn' as const,
        stateVersion: 1,
        isUndone: false,
        playerId: 'p2',
        handNumber: 1,
      },
    ]

    render(
      <ActivityHistoryModal
        open={true}
        onOpenChange={vi.fn()}
        roomCode="TEST1"
        fallbackEntries={fallbackEntries}
      />
    )

    await waitFor(() => {
      expect(screen.getByText(/Bob folded/i)).toBeInTheDocument()
    })
  })

  it('groups entries by handNumber descending', async () => {
    const mockFetch = vi.mocked(global.fetch)
    mockFetch.mockResolvedValueOnce(
      serverPage([
            { sequence: 1, entryType: 'HandStarted', amount: 0, stateVersion: 1, isUndone: false, handNumber: 2 },
            { sequence: 2, entryType: 'PlayerAction', playerName: 'Alice', action: 'Bet', amount: 50, phase: 'Flop', stateVersion: 1, isUndone: false, playerId: 'p1', handNumber: 2 },
            { sequence: 3, entryType: 'HandStarted', amount: 0, stateVersion: 1, isUndone: false, handNumber: 1 },
            { sequence: 4, entryType: 'PlayerAction', playerName: 'Bob', action: 'Call', amount: 50, phase: 'Flop', stateVersion: 1, isUndone: false, playerId: 'p2', handNumber: 1 },
          ])
    )

    render(
      <ActivityHistoryModal
        open={true}
        onOpenChange={vi.fn()}
        roomCode="TEST1"
        fallbackEntries={[]}
      />
    )

    await waitFor(() => {
      const groups = screen.getAllByRole('heading', { level: 3 })
      expect(groups[0]).toHaveTextContent('Hand 2')
      expect(groups[1]).toHaveTextContent('Hand 1')
    })
  })

  it('shows undone entries with strike-through and reduced opacity', async () => {
    const mockFetch = vi.mocked(global.fetch)
    mockFetch.mockResolvedValueOnce(
      serverPage([
            { sequence: 1, entryType: 'HandStarted', amount: 0, stateVersion: 1, isUndone: false, handNumber: 1 },
            { sequence: 2, entryType: 'PlayerAction', playerName: 'Alice', action: 'Bet', amount: 100, phase: 'Flop', stateVersion: 1, isUndone: true, playerId: 'p1', handNumber: 1 },
          ])
    )

    render(
      <ActivityHistoryModal
        open={true}
        onOpenChange={vi.fn()}
        roomCode="TEST1"
        fallbackEntries={[]}
      />
    )

    await waitFor(() => {
      const undoneEntry = screen.getByText(/Alice bet/)
      expect(undoneEntry).toHaveClass('line-through', 'opacity-50')
    })
  })

  it('calls onOpenChange when close button clicked', async () => {
    const user = userEvent.setup()
    const handleOpenChange = vi.fn()
    const mockFetch = vi.mocked(global.fetch)
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ entries: [] }))
    )

    render(
      <ActivityHistoryModal
        open={true}
        onOpenChange={handleOpenChange}
        roomCode="TEST1"
        fallbackEntries={[]}
      />
    )

    const closeButton = screen.getByRole('button', { name: /close/i })
    await user.click(closeButton)
    expect(handleOpenChange).toHaveBeenCalledWith(false)
  })

  it('displays entries newest-first within each hand', async () => {
    const mockFetch = vi.mocked(global.fetch)
    mockFetch.mockResolvedValueOnce(
      serverPage([
            { sequence: 1, entryType: 'HandStarted', amount: 0, stateVersion: 1, isUndone: false, handNumber: 1 },
            { sequence: 2, entryType: 'BlindPosted', playerName: 'Bob', amount: 20, blindType: 'BigBlind', stateVersion: 1, isUndone: false, playerId: 'p2', handNumber: 1 },
            { sequence: 3, entryType: 'PlayerAction', playerName: 'Alice', action: 'Raise', amount: 50, phase: 'PreFlop', stateVersion: 1, isUndone: false, playerId: 'p1', handNumber: 1 },
          ])
    )

    render(
      <ActivityHistoryModal
        open={true}
        onOpenChange={vi.fn()}
        roomCode="TEST1"
        fallbackEntries={[]}
      />
    )

    await waitFor(() => {
      const entries = screen.getAllByText(/Alice|Bob/)
      // Should show Alice (raise) before Bob (blind) since Alice is newer
      expect(entries[0]).toHaveTextContent('Alice')
      expect(entries[1]).toHaveTextContent('Bob')
    })
  })

  describe('paging', () => {
    it('renders hands beyond the 4th (newest hands first)', async () => {
      const entries = [1, 2, 3, 4, 5, 6].flatMap((hand) => [
        entry(hand * 10, hand),
        entry(hand * 10 + 1, hand, { entryType: 'PlayerAction', playerName: `Player${hand}`, action: 'Bet', amount: 20, phase: 'Flop', playerId: 'p1' }),
      ])
      vi.mocked(global.fetch).mockResolvedValueOnce(serverPage(entries))

      renderModal()

      await waitFor(() => {
        const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
        expect(headings).toEqual(['Hand 6', 'Hand 5', 'Hand 4', 'Hand 3', 'Hand 2', 'Hand 1'])
      })
      expect(screen.getByText(/Player6 bet/)).toBeInTheDocument()
    })

    it('shows Load older hands when total exceeds loaded entries', async () => {
      vi.mocked(global.fetch).mockResolvedValueOnce(serverPage([entry(150, 9), entry(149, 9)], 150))

      renderModal()

      expect(await screen.findByTestId('load-older-hands')).toBeInTheDocument()
    })

    it('hides Load older hands when everything is loaded or total is absent', async () => {
      vi.mocked(global.fetch).mockResolvedValueOnce(serverPage([entry(1, 1), entry(2, 1)], 2))
      const { unmount } = renderModal()
      await screen.findByText('Hand 1')
      expect(screen.queryByTestId('load-older-hands')).not.toBeInTheDocument()
      unmount()

      vi.mocked(global.fetch).mockResolvedValueOnce(new Response(JSON.stringify({ entries: [entry(1, 1)] })))
      renderModal()
      await screen.findByText('Hand 1')
      expect(screen.queryByTestId('load-older-hands')).not.toBeInTheDocument()
    })

    it('Load older hands fetches the next page by offset and merges older hands below', async () => {
      const user = userEvent.setup()
      const mockFetch = vi.mocked(global.fetch)
      mockFetch.mockResolvedValueOnce(serverPage([entry(3, 2), entry(4, 2)], 4))
      mockFetch.mockResolvedValueOnce(serverPage([entry(1, 1), entry(2, 1)], 4))

      renderModal()
      await user.click(await screen.findByTestId('load-older-hands'))

      await waitFor(() => {
        const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
        expect(headings).toEqual(['Hand 2', 'Hand 1'])
      })
      expect(mockFetch).toHaveBeenNthCalledWith(2, '/api/rooms/TEST1/activity?sort=sequence:desc&limit=100&offset=2')
      // Everything is loaded now.
      expect(screen.queryByTestId('load-older-hands')).not.toBeInTheDocument()
    })

    it('dedupes entries repeated across pages', async () => {
      const user = userEvent.setup()
      const mockFetch = vi.mocked(global.fetch)
      mockFetch.mockResolvedValueOnce(serverPage([entry(3, 1, { entryType: 'PlayerAction', playerName: 'Dup', action: 'Check', phase: 'Flop', playerId: 'p1' })], 3))
      // A new entry arrived in between, so sequence 3 is returned again on page two.
      mockFetch.mockResolvedValueOnce(serverPage([entry(3, 1, { entryType: 'PlayerAction', playerName: 'Dup', action: 'Check', phase: 'Flop', playerId: 'p1' }), entry(2, 1)], 4))

      renderModal()
      await user.click(await screen.findByTestId('load-older-hands'))

      await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2))
      await waitFor(() => expect(screen.queryByText('Loading…')).not.toBeInTheDocument())
      expect(screen.getAllByText(/Dup checked/)).toHaveLength(1)
    })

    it('disables the button while loading older hands', async () => {
      const user = userEvent.setup()
      const mockFetch = vi.mocked(global.fetch)
      mockFetch.mockResolvedValueOnce(serverPage([entry(2, 2)], 2))
      let resolveSecond!: (r: Response) => void
      mockFetch.mockReturnValueOnce(new Promise<Response>((resolve) => { resolveSecond = resolve }))

      renderModal()
      await user.click(await screen.findByTestId('load-older-hands'))

      expect(screen.getByTestId('load-older-hands')).toBeDisabled()
      expect(screen.getByTestId('load-older-hands')).toHaveTextContent('Loading…')

      await act(async () => {
        resolveSecond(serverPage([entry(1, 1)], 2))
      })
      await waitFor(() => expect(screen.queryByTestId('load-older-hands')).not.toBeInTheDocument())
    })

    it('keeps loaded entries, shows an error, and allows retry when loading older hands fails', async () => {
      const user = userEvent.setup()
      const mockFetch = vi.mocked(global.fetch)
      mockFetch.mockResolvedValueOnce(serverPage([entry(2, 2)], 3))
      mockFetch.mockRejectedValueOnce(new Error('boom'))
      mockFetch.mockResolvedValueOnce(serverPage([entry(1, 1)], 3))

      renderModal()
      await user.click(await screen.findByTestId('load-older-hands'))

      expect(await screen.findByRole('alert')).toHaveTextContent(/couldn.t load older hands/i)
      expect(screen.getByText('Hand 2')).toBeInTheDocument()
      expect(screen.getByTestId('load-older-hands')).toBeEnabled()

      await user.click(screen.getByTestId('load-older-hands'))
      await screen.findByText('Hand 1')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('ignores a response that arrives after the modal was closed, even if it reopens first', async () => {
      const mockFetch = vi.mocked(global.fetch)
      let resolveStale!: (r: Response) => void
      mockFetch.mockReturnValueOnce(new Promise<Response>((resolve) => { resolveStale = resolve }))
      // The reopened modal's own (current) request.
      mockFetch.mockResolvedValueOnce(serverPage([entry(7, 2)], 1))

      const { rerender } = renderModal()
      const closed = <ActivityHistoryModal open={false} onOpenChange={vi.fn()} roomCode="TEST1" fallbackEntries={[]} />
      const reopened = <ActivityHistoryModal open={true} onOpenChange={vi.fn()} roomCode="TEST1" fallbackEntries={[]} />
      rerender(closed)
      rerender(reopened)
      await screen.findByText('Hand 2')

      // The first (stale) request resolves late with different data and must not overwrite the current list.
      await act(async () => {
        resolveStale(serverPage([entry(1, 1)], 1))
      })

      expect(screen.getByText('Hand 2')).toBeInTheDocument()
      expect(screen.queryByText('Hand 1')).not.toBeInTheDocument()
    })

    it('does not offer Load older hands when showing fallback entries after an error', async () => {
      vi.mocked(global.fetch).mockRejectedValueOnce(new Error('Network error'))

      renderModal({ fallbackEntries: [entry(1, 1) as never] })

      await screen.findByText('Hand 1')
      expect(screen.queryByTestId('load-older-hands')).not.toBeInTheDocument()
    })
  })
})
