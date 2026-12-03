import { describe, expect, it, vi } from 'vitest';
import { onSecondBrainRefresh, refreshSecondBrain } from './secondBrainChanges';

describe('the assistant wrote to memory', () => {
    it('reaches every open page, and none that closed', () => {
        const page = vi.fn();
        const other = vi.fn();
        const stopPage = onSecondBrainRefresh(page);
        const stopOther = onSecondBrainRefresh(other);

        refreshSecondBrain();
        stopPage();
        refreshSecondBrain();
        stopOther();
        refreshSecondBrain();

        expect(page).toHaveBeenCalledTimes(1);
        expect(other).toHaveBeenCalledTimes(2);
    });

    it('keeps going when one listener throws', () => {
        const broken = vi.fn(() => {
            throw new Error('read failed');
        });
        const fine = vi.fn();
        const stops = [onSecondBrainRefresh(broken), onSecondBrainRefresh(fine)];

        expect(() => refreshSecondBrain()).not.toThrow();
        expect(fine).toHaveBeenCalledTimes(1);
        for (const stop of stops) stop();
    });

    it('does nothing with no page open', () => {
        expect(() => refreshSecondBrain()).not.toThrow();
    });
});
