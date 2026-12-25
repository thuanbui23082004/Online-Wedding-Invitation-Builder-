// src/rsvps/rsvps.service.ts
import { requirePublicCard } from '../cards/public-card';
import { isUUID } from 'class-validator';
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { GuestSide, RsvpStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface GuestResponse {
  submissionId: string;
  guestName: string;
  message: string;
  side: 'none' | 'both' | 'bride' | 'groom';
  entries: { side: 'groom' | 'bride' | 'none'; attending: 'yes' | 'no' }[];
}

export interface RsvpEntryDto {
  guestName?: string;
  phone?: string;
  side?: string;
  attending?: string;
  numAttendees?: number;
  note?: string;
}

export interface SubmitRsvpDto extends RsvpEntryDto {
  entries?: RsvpEntryDto[];
}

function parseSide(side?: string): GuestSide | null {
  if (side === 'groom') return GuestSide.groom;
  if (side === 'bride') return GuestSide.bride;
  if (side === 'both') return GuestSide.both;
  return null;
}

function parseAttending(attending?: string): RsvpStatus {
  if (attending === 'no') return RsvpStatus.no;
  if (attending === 'maybe') return RsvpStatus.maybe;
  return RsvpStatus.yes;
}

@Injectable()
export class RsvpsService {
  constructor(private readonly prisma: PrismaService) {}

  // =========================================================================
  // PUBLIC — không yêu cầu đăng nhập
  // =========================================================================

  async respond(cardId: string, data: GuestResponse) {
    if (
      !isUUID(data?.submissionId, '4') ||
      typeof data.guestName !== 'string' ||
      !data.guestName.trim() ||
      typeof data.message !== 'string' ||
      !data.message.trim() ||
      !['none', 'both', 'bride', 'groom'].includes(data.side) ||
      !Array.isArray(data.entries) ||
      data.entries.length > 2 ||
      data.entries.some(
        (e) =>
          !['yes', 'no'].includes(e?.attending) ||
          !['none', 'bride', 'groom'].includes(e?.side),
      ) ||
      new Set(data.entries.map((e) => e.side)).size !== data.entries.length ||
      (data.entries.length === 1 && data.side !== data.entries[0].side) ||
      (data.entries.length === 2 &&
        (data.side !== 'both' || data.entries.some((e) => e.side === 'none')))
    ) {
      throw new BadRequestException(
        'Vui lòng kiểm tra thông tin tham dự và lời chúc',
      );
    }
    const displayName = data.guestName.trim();
    const message = data.message.trim();
    return this.prisma.$transaction(async (tx) => {
      await requirePublicCard(tx, cardId);
      // A retry keeps the same wish ID. Only the transaction that inserted it writes RSVPs.
      const inserted = await tx.wish.createMany({
        data: [
          {
            id: data.submissionId,
            cardId,
            displayName,
            message,
            side: data.side,
            isApproved: false,
          },
        ],
        skipDuplicates: true,
      });
      if (!inserted.count) {
        const existing = await tx.wish.findUnique({
          where: {
            id: data.submissionId,
            cardId,
            displayName,
            message,
            side: data.side,
          },
          select: { id: true },
        });
        if (!existing)
          throw new ConflictException('Mã phản hồi đã được sử dụng');
      } else if (data.entries.length) {
        await tx.rsvpResponse.createMany({
          data: data.entries.map((e) => ({
            cardId,
            guestName: displayName,
            side: parseSide(e.side),
            attending: e.attending,
            note: message,
          })),
        });
      }
      return { saved: true };
    });
  }

  async submitRsvp(cardId: string, data: SubmitRsvpDto) {
    await requirePublicCard(this.prisma, cardId);
    const entries = Array.isArray(data?.entries) ? data.entries : [data];
    if (
      !entries.length ||
      entries.some(
        (entry) =>
          !entry?.attending ||
          !['yes', 'no', 'maybe'].includes(entry.attending) ||
          (entry.numAttendees !== undefined &&
            (!Number.isInteger(entry.numAttendees) || entry.numAttendees < 1)),
      )
    ) {
      throw new BadRequestException('Phản hồi tham dự không hợp lệ');
    }
    if (Array.isArray(data.entries)) {
      return this.prisma.$transaction(
        data.entries.map((entry) =>
          this.prisma.rsvpResponse.create({
            data: {
              cardId,
              guestName: (entry.guestName ?? data.guestName) || 'Khách mời',
              phone: entry.phone ?? data.phone,
              side: parseSide(entry.side),
              attending: parseAttending(entry.attending),
              numAttendees: entry.numAttendees ?? 1,
              note: entry.note,
            },
          }),
        ),
      );
    }

    // Single RSVP entry (backward compatible)
    return this.prisma.rsvpResponse.create({
      data: {
        cardId,
        guestName: data.guestName || 'Khách mời',
        phone: data.phone,
        side: parseSide(data.side),
        attending: parseAttending(data.attending),
        numAttendees: data.numAttendees || 1,
        note: data.note,
      },
    });
  }

  // =========================================================================
  // PRIVATE — yêu cầu đăng nhập (chủ sở hữu thiệp)
  // =========================================================================

  /**
   * Lấy toàn bộ danh sách RSVP của tất cả thiệp thuộc user.
   */
  async getAllRsvps(userId: string) {
    return this.prisma.rsvpResponse.findMany({
      where: { card: { userId } },
      include: {
        card: { select: { title: true } },
        guest: { select: { side: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Lấy danh sách RSVP của một thiệp cụ thể.
   */
  async getRsvpsByCard(cardId: string, userId: string) {
    const card = await this.prisma.card.findUnique({
      where: { id: cardId, userId },
      select: { id: true },
    });
    if (!card) throw new NotFoundException('Không tìm thấy thiệp');

    return this.prisma.rsvpResponse.findMany({
      where: { cardId, card: { userId } },
      include: {
        guest: { select: { side: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }
}
