import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthContext } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateTagDto, UpdateTagDto } from './dto/tag.dto';

@Injectable()
export class TagsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(context: AuthContext, input: CreateTagDto) {
    const hospitalId = requireHospital(context);
    const name = input.name.trim();
    if (!name) throw new BadRequestException('Tag name is required');
    await this.assertUniqueName(hospitalId, context.userId, name);
    try {
      return await this.prisma.userTag.create({
        data: {
          userId: context.userId,
          hospitalId,
          tagName: name,
          color: input.color,
        },
        select: tagSelect,
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) throw tagNameConflict();
      throw error;
    }
  }

  async list(context: AuthContext) {
    const hospitalId = requireHospital(context);
    return this.prisma.userTag.findMany({
      where: { userId: context.userId, hospitalId },
      select: tagSelect,
      orderBy: { tagName: 'asc' },
    });
  }

  async update(context: AuthContext, tagId: string, input: UpdateTagDto) {
    const hospitalId = requireHospital(context);
    if (input.name === undefined && input.color === undefined) {
      throw new BadRequestException('At least one tag field is required');
    }
    const tag = await this.prisma.userTag.findFirst({
      where: { id: tagId, userId: context.userId, hospitalId },
      select: { id: true },
    });
    if (!tag) throw new NotFoundException('Tag not found');
    if (input.name !== undefined) {
      const name = input.name.trim();
      if (!name) throw new BadRequestException('Tag name is required');
      await this.assertUniqueName(hospitalId, context.userId, name, tagId);
      input.name = name;
    }
    try {
      return await this.prisma.userTag.update({
        where: {
          id_userId_hospitalId: {
            id: tagId,
            userId: context.userId,
            hospitalId,
          },
        },
        data: {
          ...(input.name !== undefined ? { tagName: input.name } : {}),
          ...(input.color !== undefined ? { color: input.color } : {}),
          updatedAt: new Date(),
        },
        select: tagSelect,
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) throw tagNameConflict();
      throw error;
    }
  }

  async remove(context: AuthContext, tagId: string) {
    const hospitalId = requireHospital(context);
    const tag = await this.prisma.userTag.findFirst({
      where: { id: tagId, userId: context.userId, hospitalId },
      select: { id: true },
    });
    if (!tag) throw new NotFoundException('Tag not found');
    await this.prisma.userTag.delete({
      where: {
        id_userId_hospitalId: {
          id: tagId,
          userId: context.userId,
          hospitalId,
        },
      },
    });
    return { success: true };
  }

  private async assertUniqueName(
    hospitalId: string,
    userId: string,
    name: string,
    exceptTagId?: string,
  ) {
    const existing = await this.prisma.userTag.findFirst({
      where: {
        userId,
        hospitalId,
        id: exceptTagId ? { not: exceptTagId } : undefined,
        tagName: { equals: name, mode: 'insensitive' },
      },
      select: { id: true },
    });
    if (existing) throw tagNameConflict();
  }
}

const tagSelect = {
  id: true,
  tagName: true,
  color: true,
  createdAt: true,
  updatedAt: true,
} as const;

function requireHospital(context: AuthContext): string {
  if (!context.hospitalId) throw new ForbiddenException();
  return context.hospitalId;
}

function isUniqueConstraintError(
  error: unknown,
): error is Prisma.PrismaClientKnownRequestError {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

function tagNameConflict(): ConflictException {
  return new ConflictException({
    code: 'TAG_NAME_EXISTS',
    message: 'A tag with this name already exists',
  });
}
