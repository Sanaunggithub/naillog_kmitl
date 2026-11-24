import { Injectable } from '@nestjs/common';
import { User } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthInterface, AuthRole, HospitalOption } from '../auth/auth.types';

const ROLES_BY_INTERFACE: Record<AuthInterface, AuthRole[]> = {
  app: ['doctor', 'hospital_staff'],
  hospital_admin_web: ['hospital_admin'],
  system_admin_web: ['system_admin'],
};

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findByEmail(email: string): Promise<{
    user: User;
    emailAddressId: string;
    emailAddressActive: boolean;
  } | null> {
    const address = await this.prisma.userEmailAddress.findFirst({
      where: { email },
      include: { user: true },
    });
    return address
      ? {
          user: address.user,
          emailAddressId: address.id,
          emailAddressActive: address.isUserActive,
        }
      : null;
  }

  async findByIdentityDocumentHash(hash: string): Promise<User | null> {
    return this.prisma.user.findFirst({
      where: { identityDocumentNumberHash: hash },
    });
  }

  async findByMedicalLicense(license: string): Promise<User | null> {
    return this.prisma.user.findFirst({
      where: {
        medicalLicenseNumber: { equals: license, mode: 'insensitive' },
      },
    });
  }

  async hasSystemAdminGrant(
    userId: string,
    emailAddressId?: string,
  ): Promise<boolean> {
    return (
      (await this.prisma.systemAdminGrant.count({
        where: {
          userId,
          revokedAt: null,
          ...(emailAddressId ? { emailAddressId } : {}),
          email: { isUserActive: true },
        },
      })) > 0
    );
  }

  async getEligibleHospitals(
    userId: string,
    authInterface: Exclude<AuthInterface, 'system_admin_web'>,
  ): Promise<HospitalOption[]> {
    const allowedRoles = ROLES_BY_INTERFACE[authInterface];
    const memberships = await this.prisma.hospitalMembership.findMany({
      where: {
        userId,
        status: 'active',
        hospital: { status: 'active', deletedAt: null },
        roles: {
          some: { role: { in: allowedRoles }, revokedAt: null },
        },
      },
      include: {
        hospital: true,
        roles: {
          where: { role: { in: allowedRoles }, revokedAt: null },
          select: { role: true },
        },
      },
      orderBy: { hospital: { nameEn: 'asc' } },
    });

    return memberships.map(({ hospital, roles }) => ({
      id: hospital.id,
      name: hospital.nameEn,
      address: hospital.address,
      roles: roles.map(({ role }) => role as AuthRole),
    }));
  }

  async hasAnyActiveHospitalRole(userId: string): Promise<boolean> {
    return (
      (await this.prisma.hospitalMembership.count({
        where: {
          userId,
          status: 'active',
          hospital: { status: 'active', deletedAt: null },
          roles: { some: { revokedAt: null } },
        },
      })) > 0
    );
  }

  async isSessionRoleActive(
    userId: string,
    authInterface: AuthInterface,
    hospitalId: string | null,
    role: string | null,
  ): Promise<boolean> {
    if (authInterface === 'system_admin_web') {
      return (
        hospitalId === null &&
        role === null &&
        (await this.hasSystemAdminGrant(userId))
      );
    }

    if (
      !hospitalId ||
      !role ||
      !ROLES_BY_INTERFACE[authInterface].includes(role as AuthRole)
    ) {
      return false;
    }

    return (
      (await this.prisma.hospitalMembership.count({
        where: {
          userId,
          hospitalId,
          status: 'active',
          hospital: { status: 'active', deletedAt: null },
          roles: { some: { role, revokedAt: null } },
        },
      })) > 0
    );
  }

  async getProfile(userId: string) {
    return this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        title: true,
        hospitalMemberships: {
          where: {
            status: 'active',
            hospital: { status: 'active', deletedAt: null },
          },
          include: {
            hospital: { select: { id: true, nameEn: true } },
            roles: {
              where: { revokedAt: null },
              select: { role: true },
            },
          },
          orderBy: { hospital: { nameEn: 'asc' } },
        },
      },
    });
  }
}
