import {
  BackupObjectLayout,
  type LayoutItem,
  type LayoutPatient,
} from './backup-object-layout';

const HOSPITAL = 'c6ad024e-9279-4773-9f86-f0e49cbaa8d3';
const PATIENT = 'd20d370e-41c0-424b-a9a3-59101a3ff082';
const PHOTO = '7a6dcc3d-fc09-4d4c-aca5-480f9cfaadbf';
const BASE = `hospitals/${HOSPITAL}/patients/${PATIENT}`;

function patient(overrides: Partial<LayoutPatient> = {}): LayoutPatient {
  return {
    hospitalId: HOSPITAL,
    hospitalName: 'Naillog Hospital A',
    hospitalDeleted: false,
    patientId: PATIENT,
    patientHn: '000001-69',
    patientDeleted: false,
    ...overrides,
  };
}

function item(overrides: Partial<LayoutItem> = {}): LayoutItem {
  return {
    key: `${BASE}/photos/${PHOTO}/original.jpg`,
    kind: 'photo',
    variant: 'original',
    id: PHOTO,
    hospitalId: HOSPITAL,
    patientId: PATIENT,
    itemDeleted: false,
    takenAt: new Date('2026-12-12T08:38:42.000Z'), // 15:38:42 Bangkok
    area: 'left_hand',
    digit: 5,
    mode: 'clinical',
    fileName: null,
    ...overrides,
  };
}

const noIds = /[0-9a-f]{8}-[0-9a-f]{4}-/;

describe('BackupObjectLayout (readable objects/ names)', () => {
  it('names photos and their copies readable first, short id last', () => {
    const layout = new BackupObjectLayout(
      [patient()],
      [
        item(),
        item({
          key: `${BASE}/photos/${PHOTO}/thumbnail.jpg`,
          variant: 'thumbnail',
        }),
        item({
          key: `${BASE}/photos/${PHOTO}/display.jpg`,
          variant: 'display',
        }),
      ],
    );
    const folder = 'Naillog-Hospital-A/000001-69';
    const name = '000001-69_LH-D5_Clinical_20261212-153842_7a6dcc3d';
    expect(layout.pathFor(`${BASE}/photos/${PHOTO}/original.jpg`)).toBe(
      `${folder}/${name}.jpg`,
    );
    expect(layout.pathFor(`${BASE}/photos/${PHOTO}/thumbnail.jpg`)).toBe(
      `${folder}/${name}_thumbnail.jpg`,
    );
    expect(layout.pathFor(`${BASE}/photos/${PHOTO}/display.jpg`)).toBe(
      `${folder}/${name}_display.jpg`,
    );
  });

  it('names consent signatures, profile photos and unreferenced files', () => {
    const consentId = '9d4d3658-d6fb-4026-b013-376ab3016421';
    const layout = new BackupObjectLayout(
      [patient()],
      [
        item({
          key: `${BASE}/consent/${consentId}.png`,
          kind: 'consent',
          id: consentId,
          takenAt: new Date('2026-12-12T08:00:00.000Z'),
          area: null,
          digit: null,
          mode: null,
        }),
        item({
          key: `${BASE}/profile/2b7c0e11-0000-4000-8000-000000000000.thumbnail.jpg`,
          kind: 'profile',
          variant: 'thumbnail',
          id: '2b7c0e11-0000-4000-8000-000000000000',
          takenAt: new Date('2026-12-12T08:05:00.000Z'),
          area: null,
          digit: null,
          mode: null,
        }),
      ],
    );
    expect(layout.pathFor(`${BASE}/consent/${consentId}.png`)).toBe(
      'Naillog-Hospital-A/000001-69/000001-69_consent-signature_20261212-150000_9d4d3658.png',
    );
    expect(
      layout.pathFor(
        `${BASE}/profile/2b7c0e11-0000-4000-8000-000000000000.thumbnail.jpg`,
      ),
    ).toBe(
      'Naillog-Hospital-A/000001-69/000001-69_profile_20261212-150500_2b7c0e11_thumbnail.jpg',
    );
    expect(layout.pathFor(`seed/${BASE}/consent-signature.png`)).toMatch(
      /^Naillog-Hospital-A\/000001-69\/000001-69_consent-signature_[0-9a-f]{8}\.png$/,
    );
    expect(layout.pathFor(`${BASE}/photos/${PHOTO}/stray.jpg`)).toMatch(
      /^Naillog-Hospital-A\/000001-69\/000001-69_stray_[0-9a-f]{8}\.jpg$/,
    );
    expect(layout.pathFor(`${BASE}/consent/${PHOTO}.png`)).toMatch(
      /^Naillog-Hospital-A\/000001-69\/000001-69_file_[0-9a-f]{8}\.png$/,
    );
  });

  it('marks soft-deleted items, patients and hospitals', () => {
    const p2 = 'eeeeeeee-0000-4000-8000-000000000000';
    const h2 = 'ffffffff-0000-4000-8000-000000000000';
    const layout = new BackupObjectLayout(
      [
        patient(),
        patient({
          patientId: p2,
          patientHn: '000002-69',
          patientDeleted: true,
        }),
        patient({
          hospitalId: h2,
          hospitalName: 'Old Clinic',
          hospitalDeleted: true,
          patientId: 'dddddddd-0000-4000-8000-000000000000',
        }),
      ],
      [
        item({ key: 'a', itemDeleted: true }),
        item({ key: 'b', patientId: p2 }),
        item({
          key: 'c',
          hospitalId: h2,
          patientId: 'dddddddd-0000-4000-8000-000000000000',
        }),
      ],
    );
    expect(layout.pathFor('a')).toMatch(
      /^Naillog-Hospital-A\/000001-69\/deleted\/000001-69_/,
    );
    expect(layout.pathFor('b')).toMatch(
      /^Naillog-Hospital-A\/000002-69_deleted\/000002-69_/,
    );
    expect(layout.pathFor('c')).toMatch(/^Old-Clinic_deleted\/000001-69\//);
  });

  it('never mixes hospitals or patients that share a name (BR-02)', () => {
    const otherHospital = 'aaaaaaaa-0000-4000-8000-000000000000';
    const otherPatient = 'bbbbbbbb-0000-4000-8000-000000000000';
    const layout = new BackupObjectLayout(
      [
        patient(),
        patient({ patientId: otherPatient }),
        patient({
          hospitalId: otherHospital,
          patientId: 'cccccccc-0000-4000-8000-000000000000',
        }),
      ],
      [
        item({ key: 'a' }),
        item({ key: 'b', patientId: otherPatient }),
        item({
          key: 'c',
          hospitalId: otherHospital,
          patientId: 'cccccccc-0000-4000-8000-000000000000',
        }),
      ],
    );
    expect(layout.pathFor('a')).toMatch(
      /^Naillog-Hospital-A_c6ad024e\/000001-69_d20d370e\//,
    );
    expect(layout.pathFor('b')).toMatch(
      /^Naillog-Hospital-A_c6ad024e\/000001-69_bbbbbbbb\//,
    );
    expect(layout.pathFor('c')).toMatch(
      /^Naillog-Hospital-A_aaaaaaaa\/000001-69\//,
    );
  });

  it('gives every file a unique, safe path; unknown files go to _other/', () => {
    const layout = new BackupObjectLayout(
      [patient({ hospitalName: '../โรงพยาบาล', patientHn: '../..' })],
      [item({ key: 'a' }), item({ key: 'b' })],
    );
    const a = layout.pathFor('a');
    const b = layout.pathFor('b');
    expect(b).toBe(a.replace(/\.bin$/, '_2.bin'));
    for (const path of [a, b]) {
      expect(path).toMatch(/^[A-Za-z0-9_./-]+$/);
      expect(path.split('/')).not.toContain('..');
      expect(path).not.toMatch(noIds);
    }
    expect(layout.pathFor('misc/logo.png')).toMatch(
      /^_other\/logo_[0-9a-f]{8}\.png$/,
    );
    expect(
      layout.pathFor(
        'seed/hospitals/8580ae0e-f030-4e17-841d-e418aebbf545/patients/3ba9064c-3329-4fc7-b510-379292aa9bae/consent-signature.png',
      ),
    ).toMatch(/^_other\/consent-signature_[0-9a-f]{8}\.png$/);
  });

  it('uses the file name stored with the photo', () => {
    const stored = '000001-69_RF-D1_Dermoscope_20261212-153842_7a6dcc3d.jpg';
    const layout = new BackupObjectLayout(
      [patient()],
      [
        item({ fileName: stored }),
        item({
          key: `${BASE}/photos/${PHOTO}/thumbnail.jpg`,
          variant: 'thumbnail',
          fileName: stored,
        }),
        item({ key: 'evil', fileName: '../../etc/passwd' }),
      ],
    );
    expect(layout.pathFor(`${BASE}/photos/${PHOTO}/original.jpg`)).toBe(
      `Naillog-Hospital-A/000001-69/${stored}`,
    );
    expect(layout.pathFor(`${BASE}/photos/${PHOTO}/thumbnail.jpg`)).toBe(
      'Naillog-Hospital-A/000001-69/000001-69_RF-D1_Dermoscope_20261212-153842_7a6dcc3d_thumbnail.jpg',
    );
    const evil = layout.pathFor('evil');
    expect(evil.startsWith('Naillog-Hospital-A/000001-69/')).toBe(true);
    expect(evil.split('/')).not.toContain('..');
    expect(evil.split('/')).toHaveLength(3);
  });
});
