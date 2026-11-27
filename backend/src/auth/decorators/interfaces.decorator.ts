import { SetMetadata } from '@nestjs/common';
import type { AuthInterface } from '../auth.types';

export const INTERFACES_KEY = 'interfaces';
export const Interfaces = (...interfaces: AuthInterface[]) =>
  SetMetadata(INTERFACES_KEY, interfaces);
