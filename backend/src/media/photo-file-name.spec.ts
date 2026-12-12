import { photoExtension, photoFileName } from './photo-file-name';

const base = {
  id: 'd1b7cbd3-4765-489b-9733-5facf825c45b',
  patientHn: 'HN-000123',
  area: 'left_hand',
  digit: 5,
  mode: 'clinical',
  // 08:38:42 UTC is 15:38:42 in Bangkok.
  takenAt: new Date('2026-12-12T08:38:42.000Z'),
  extension: 'jpg',
};

describe('photoFileName', () => {
  it('builds HN_Area-Digit_Mode_BangkokTime_id names', () => {
    expect(photoFileName(base)).toBe(
      'HN-000123_LH-D5_Clinical_20261212-153842_d1b7cbd3.jpg',
    );
    expect(
      photoFileName({
        ...base,
        area: 'right_foot',
        digit: 1,
        mode: 'dermoscope',
        extension: 'png',
      }),
    ).toBe('HN-000123_RF-D1_Dermoscope_20261212-153842_d1b7cbd3.png');
  });

  it('uses the Bangkok date across midnight UTC', () => {
    expect(
      photoFileName({ ...base, takenAt: new Date('2026-12-12T18:05:00.000Z') }),
    ).toContain('_20261213-010500_');
  });

  it('keeps names ASCII-safe for headers and ZIPs', () => {
    expect(photoFileName({ ...base, patientHn: 'HN 00/1"x' })).toMatch(
      /^HN-00-1-x_LH-D5_/,
    );
  });

  it('picks the extension from the content type, then the key', () => {
    expect(photoExtension('image/jpeg', 'a/original.png')).toBe('jpg');
    expect(photoExtension(null, 'a/display.png')).toBe('png');
    expect(photoExtension(null, 'a/file.exe')).toBe('bin');
  });
});
