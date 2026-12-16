import { AUTO_HN_SQL_PATTERN, formatAutoHn } from './patient-hn';

describe('automatic patient HN', () => {
  it('pads the running number to six digits and grows past it, with no year suffix', () => {
    expect(formatAutoHn(1)).toBe('000001');
    expect(formatAutoHn(123456)).toBe('123456');
    expect(formatAutoHn(1234567)).toBe('1234567');
  });

  it('counts new HNs and the earlier year-suffixed ones, not other typed HNs', () => {
    const pattern = new RegExp(AUTO_HN_SQL_PATTERN);
    expect(pattern.test('000124')).toBe(true);
    expect(pattern.test('000123-69')).toBe(true);
    expect(pattern.test('OLD-77')).toBe(false);
    expect(pattern.test('12345')).toBe(false);
    expect(pattern.test('000123-6')).toBe(false);
  });
});
