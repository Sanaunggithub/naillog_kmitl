export const AuditAction = {
  CREATED: 'CREATED',
  UPDATED: 'UPDATED',
  SOFT_DELETED: 'SOFT_DELETED',
  RESTORED: 'RESTORED',
  ROLE_ADDED: 'ROLE_ADDED',
  ROLE_REMOVED: 'ROLE_REMOVED',
  INVITATION_SENT: 'INVITATION_SENT',
  INVITATION_RESENT: 'INVITATION_RESENT',
  INVITATION_REVOKED: 'INVITATION_REVOKED',
  INVITATION_ACCEPTED: 'INVITATION_ACCEPTED',
  LOGIN: 'LOGIN',
  LOGIN_FAILED: 'LOGIN_FAILED',
  LOGOUT: 'LOGOUT',
  SWITCHED_HOSPITAL: 'SWITCHED_HOSPITAL',
  SWITCHED_ROLE: 'SWITCHED_ROLE',
  PASSWORD_CHANGED: 'PASSWORD_CHANGED',
  VIEW: 'VIEW',
  PRINT: 'PRINT',
  EXPORT: 'EXPORT',
  BACKUP_STARTED: 'BACKUP_STARTED',
} as const;

export type AuditAction = (typeof AuditAction)[keyof typeof AuditAction];

export const AuditItemType = {
  AUTHENTICATION: 'authentication',
  SESSION: 'session',
  USER: 'user',
  HOSPITAL: 'hospital',
  INVITATION: 'invitation',
  PATIENT: 'patient',
  PHOTO_LOG: 'photo_log',
  PHOTO: 'photo',
  NOTE: 'note',
  CONSENT: 'consent',
  BACKUP: 'backup',
} as const;

export type AuditItemType = (typeof AuditItemType)[keyof typeof AuditItemType];
