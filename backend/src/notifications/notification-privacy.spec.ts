import { notificationContent } from './notifications.service';

describe('notification privacy (FR-NOT-03)', () => {
  const denylist = [
    'PatientNameDenylist',
    'HN-DENYLIST-001',
    'clinical note text denylist',
    'photo-object-key-denylist',
  ];
  const payloads: Array<{ type: string; payload: Record<string, unknown> }> = [
    {
      type: 'role_added',
      payload: {
        hospitalName: 'Notification Test Hospital',
        role: 'doctor',
        actorName: 'Admin Example',
        actorRole: 'hospital_admin',
      },
    },
    {
      type: 'role_removed',
      payload: {
        hospitalName: 'Notification Test Hospital',
        role: 'doctor',
        actorName: 'Admin Example',
        actorRole: 'hospital_admin',
      },
    },
    {
      type: 'profile_changed',
      payload: { fields: ['firstName', 'emailAtThisHospital'] },
    },
    { type: 'account_disabled', payload: {} },
    { type: 'account_enabled', payload: {} },
    { type: 'note_edited', payload: { actorName: 'Doctor Example' } },
    { type: 'note_deleted', payload: { actorName: 'Doctor Example' } },
  ];

  it.each(payloads)('does not disclose clinical data for $type', (event) => {
    const serialized = JSON.stringify({
      payload: event.payload,
      content: notificationContent(event.type, event.payload),
    }).toLowerCase();

    for (const forbidden of denylist) {
      expect(serialized).not.toContain(forbidden.toLowerCase());
    }
  });

  it('renders only the note event and actor name, never note text', () => {
    const content = notificationContent('note_edited', {
      actorName: 'Doctor Example',
      currentText: 'clinical note text denylist',
      patientName: 'PatientNameDenylist',
      patientHn: 'HN-DENYLIST-001',
      photoKey: 'photo-object-key-denylist',
    });

    expect(content.body).toBe('a note you wrote was edited by Doctor Example');
    expect(JSON.stringify(content)).not.toContain(
      'clinical note text denylist',
    );
  });
});
