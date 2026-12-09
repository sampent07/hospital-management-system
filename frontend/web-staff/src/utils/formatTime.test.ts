import { describe, expect, it } from 'vitest';
import { formatDurationMinutes, formatFacilityDateTime } from './formatTime';

describe('formatFacilityDateTime', () => {
  it('converts UTC to the facility time across midnight', () => {
    const text = formatFacilityDateTime('2026-12-08T18:15:00Z');
    expect(text).toContain('01:15:00');
    expect(text).toContain('09/12/2026');
  });

  it('uses a placeholder when no valid timestamp is available', () => {
    expect(formatFacilityDateTime(null)).toBe('--:--');
    expect(formatFacilityDateTime('invalid')).toBe('--:--');
  });
});

describe('formatDurationMinutes', () => {
  it('displays whole hours and remaining minutes', () => {
    expect(formatDurationMinutes(3900)).toBe('1h 5p');
  });
});
