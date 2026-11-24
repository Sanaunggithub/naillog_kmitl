import type { Request } from 'express';
import type { AuthContext } from '../auth.types';

export type AuthenticatedRequest = Request & { authContext?: AuthContext };
