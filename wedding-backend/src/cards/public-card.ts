import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

// Public forms must not accept submissions to drafts, expired or private invitations.
export async function requirePublicCard(
  db: Prisma.TransactionClient,
  id: string,
) {
  const card = await db.card.findUnique({
    where: {
      id,
      status: 'published',
      isPublic: true,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
    select: { id: true },
  });
  if (!card)
    throw new NotFoundException('Thiệp chưa công khai hoặc đã hết hạn');
}
