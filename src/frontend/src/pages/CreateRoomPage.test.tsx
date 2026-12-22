import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import CreateRoomPage from './CreateRoomPage';

vi.mock('../hooks/useApiWarmUp', () => ({ useApiWarmUp: () => {} }));

describe('CreateRoomPage betting structure', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue({ json: async () => ({ success: true, roomCode: 'ABC123' }) });
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  const submit = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole('button', { name: /create game/i }));
    return JSON.parse(fetchMock.mock.calls[0][1].body);
  };

  it('defaults to No Limit', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><CreateRoomPage /></MemoryRouter>);

    expect(screen.getByTestId('betting-structure-nolimit')).toHaveAttribute('aria-pressed', 'true');
    expect((await submit(user)).bettingStructure).toBe('NoLimit');
  });

  it('sends Pot Limit when chosen and keeps it across preset changes', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><CreateRoomPage /></MemoryRouter>);

    await user.click(screen.getByRole('button', { name: /custom setup/i }));
    await user.click(screen.getByTestId('betting-structure-potlimit'));
    await user.click(screen.getByRole('button', { name: /deep stack/i }));

    expect(screen.getByTestId('betting-structure-potlimit')).toHaveAttribute('aria-pressed', 'true');
    const body = await submit(user);
    expect(body).toMatchObject({ bettingStructure: 'PotLimit', startingStack: 5000 });
  });
});
