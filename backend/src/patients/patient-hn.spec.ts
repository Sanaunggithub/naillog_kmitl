import { formatAutoHn, thaiYearSuffix } from './patient-hn';

describe('automatic patient HN', () => {
  it('uses the Thai Buddhist year in Bangkok', () => {
    expect(thaiYearSuffix(new Date('2026-06-01T00:00:00Z'))).toBe('69');
    // 31 Dec 2026 18:00 UTC is already 1 Jan 2027 in Bangkok (B.E. 2570).
    expect(thaiYearSuffix(new Date('2026-12-31T18:00:00Z'))).toBe('70');
    expect(thaiYearSuffix(new Date('2057-03-01T00:00:00Z'))).toBe('00');
  });

  it('pads the running number to six digits and grows past it', () => {
    expect(formatAutoHn(1, '69')).toBe('000001-69');
    expect(formatAutoHn(123456, '70')).toBe('123456-70');
    expect(formatAutoHn(1234567, '70')).toBe('1234567-70');
  });
});
