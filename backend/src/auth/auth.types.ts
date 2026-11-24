export type AuthInterface = 'app' | 'hospital_admin_web' | 'system_admin_web';
export type AuthRole =
  'doctor' | 'hospital_staff' | 'hospital_admin' | 'system_admin';
export type RoleName = Uppercase<AuthRole>;

export interface AuthContext {
  userId: string;
  sessionId: string;
  interface: AuthInterface;
  hospitalId: string | null;
  role: AuthRole;
}

export interface HospitalOption {
  id: string;
  name: string;
  address: string;
  roles: AuthRole[];
}
