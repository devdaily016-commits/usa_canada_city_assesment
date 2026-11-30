import type { ConfigService } from '@nestjs/config';
import type { Environment } from '../config/environment.js';
import type { DatabaseService } from '../database/database.service.js';
import { SuggestionCounter } from './suggestion-counter.js';

describe('SuggestionCounter', () => {
  const query = vi.fn();
  let counter: SuggestionCounter;

  beforeEach(() => {
    query.mockReset().mockResolvedValue({});
    counter = new SuggestionCounter(
      { query } as unknown as DatabaseService,
      {} as ConfigService<Environment, true>,
    );
  });

  /** The [ids, counts] parameters of one database write. */
  const written = (call: number) => query.mock.calls[call][1] as unknown;

  it('does not touch the database when recording', () => {
    counter.record([1, 2, 3]);
    expect(query).not.toHaveBeenCalled();
  });

  it('writes the totals in one statement, once', async () => {
    counter.record([1, 2]);
    counter.record([2]);
    await counter.flush();
    await counter.flush();

    expect(query).toHaveBeenCalledTimes(1);
    expect(written(0)).toEqual([
      [1, 2],
      [1, 2],
    ]);
  });

  it('keeps counts after a failed write and retries them', async () => {
    query.mockRejectedValueOnce(new Error('connection lost'));
    counter.record([1]);
    await counter.flush();

    counter.record([1, 2]);
    await counter.flush();

    expect(written(1)).toEqual([
      [1, 2],
      [2, 1],
    ]);
  });

  it('writes one batch at a time and loses nothing recorded meanwhile', async () => {
    let finishFirstWrite = (): void => {};
    query.mockImplementationOnce(
      () => new Promise<void>((resolve) => (finishFirstWrite = resolve)),
    );
    counter.record([1]);
    const first = counter.flush();
    await vi.waitFor(() => expect(query).toHaveBeenCalledTimes(1));

    counter.record([2]);
    const second = counter.flush();
    await Promise.resolve();
    expect(query).toHaveBeenCalledTimes(1);

    finishFirstWrite();
    await Promise.all([first, second]);
    expect(written(1)).toEqual([[2], [1]]);
  });
});
