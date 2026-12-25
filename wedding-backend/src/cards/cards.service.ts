import { patchCanvas, CanvasPatchDto } from '../canvas-patch';
// src/cards/cards.service.ts
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CardStatus, Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { AssetsService } from '../assets/assets.service';

import { CreateCardDto } from './dto/create-card.dto';
import { UpdateCardDto } from './dto/update-card.dto';
import { QueryCardDto } from './dto/query-card.dto';
import { CreateCardBlockDto } from './dto/create-card-block.dto';
import { UpdateCardBlockDto } from './dto/update-card-block.dto';
import { BatchUpdateBlocksDto } from './dto/batch-update-blocks.dto';
import { ReorderBlockDto, ReorderAction } from './dto/reorder-block.dto';
import { SaveCanvasDto } from './dto/save-canvas.dto';

// ── Tiện ích sinh slug ───────────────────────────────────────────────────────
function toSlugBase(text: string): string {
  // Chuyển tiếng Việt và ký tự đặc biệt thành slug Latin cơ bản
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // bỏ dấu
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s-]/g, '') // giữ lại chữ, số, dấu cách, gạch ngang
    .trim()
    .replace(/[\s-]+/g, '-')
    .replace(/^-|-$/g, ''); // khoảng trắng -> gạch ngang
}

function randomSuffix(): string {
  return Math.random().toString(36).substring(2, 7); // 5 ký tự ngẫu nhiên
}

@Injectable()
export class CardsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly assetsService: AssetsService,
  ) {}

  // ============================================================
  // PRIVATE HELPERS
  // ============================================================

  /**
   * Sinh slug duy nhất từ title, tự thêm suffix nếu trùng.
   * Thử tối đa 5 lần trước khi báo lỗi (trường hợp cực hiếm).
   */
  private async generateUniqueSlug(title: string): Promise<string> {
    const base = toSlugBase(title) || 'thep';
    for (let attempt = 0; attempt < 5; attempt++) {
      const slug = attempt === 0 ? base : `${base}-${randomSuffix()}`;
      const existing = await this.prisma.card.findUnique({
        where: { slug },
        select: { id: true },
      });
      if (!existing) return slug;
    }
    // Dùng timestamp làm fallback an toàn tuyệt đối
    return `${base}-${Date.now()}`;
  }

  /**
   * Kiểm tra card thuộc user đang request.
   * Ném ForbiddenException nếu không phải chủ sở hữu.
   */
  private async verifyCardOwner(cardId: string, userId: string) {
    const card = await this.prisma.card.findUnique({
      where: { id: cardId },
      select: {
        id: true,
        userId: true,
        viewCount: true,
        publishedAt: true,
        slug: true,
      },
    });
    if (!card) throw new NotFoundException('Không tìm thấy thiệp');
    if (card.userId !== userId)
      throw new ForbiddenException('Bạn không có quyền thao tác thiệp này');
    return card;
  }

  /**
   * Kiểm tra block thuộc đúng cardId VÀ cardId thuộc đúng userId.
   * 2 lớp kiểm tra tránh IDOR (user A đoán blockId của user B).
   */
  private async verifyBlockOwner(
    blockId: string,
    cardId: string,
    userId: string,
  ) {
    const block = await this.prisma.cardBlock.findUnique({
      where: { id: blockId },
    });
    if (!block) throw new NotFoundException('Không tìm thấy block');
    if (block.cardId !== cardId)
      throw new ForbiddenException('Block không thuộc thiệp này');
    await this.verifyCardOwner(cardId, userId); // xác thực thêm lớp 2
    return block;
  }

  // ============================================================
  // PUBLIC & STATS
  // ============================================================

  /**
   * Kiểm tra slug hợp lệ và chưa tồn tại
   */
  async checkSlug(slug: string, excludeCardId?: string) {
    if (!slug || typeof slug !== 'string') return { isAvailable: false };
    const query: Prisma.CardWhereInput = { slug };
    if (excludeCardId) {
      query.id = { not: excludeCardId };
    }
    const existing = await this.prisma.card.findFirst({
      where: query,
      select: { id: true },
    });
    return { isAvailable: !existing };
  }

  /**
   * Lấy thống kê của một thiệp (Chỉ chủ thiệp)
   */
  async getCardStats(cardId: string, userId: string) {
    const card = await this.verifyCardOwner(cardId, userId);

    const [totalWishes, totalGuestsInvited, [stats]] = await Promise.all([
      this.prisma.wish.count({ where: { cardId } }),
      this.prisma.guest.count({ where: { cardId } }),
      this.prisma.$queryRaw<
        {
          totalRsvps: number;
          totalAttendees: number;
          attendingGroom: number;
          attendingBride: number;
          notAttending: number;
        }[]
      >`
        SELECT count(*)::int AS "totalRsvps",
          COALESCE(sum(r.num_attendees) FILTER (WHERE r.attending = 'yes'), 0)::int AS "totalAttendees",
          COALESCE(sum(r.num_attendees) FILTER (WHERE r.attending = 'yes' AND COALESCE(g.side, r.side) = 'groom'), 0)::int AS "attendingGroom",
          COALESCE(sum(r.num_attendees) FILTER (WHERE r.attending = 'yes' AND COALESCE(g.side, r.side) = 'bride'), 0)::int AS "attendingBride",
          COALESCE(sum(r.num_attendees) FILTER (WHERE r.attending = 'no'), 0)::int AS "notAttending"
        FROM rsvp_responses r LEFT JOIN guests g ON g.id = r.guest_id
        WHERE r.card_id = ${cardId}::uuid`,
    ]);
    return {
      viewCount: card.viewCount,
      totalWishes,
      totalGuestsInvited,
      ...stats,
    };
  }

  // ============================================================
  // 1. CARDS CRUD
  // ============================================================

  /**
   * Tạo thiệp mới.
   * Nếu có templateId → clone toàn bộ TemplateBlock vào CardBlock trong 1 transaction.
   * Nếu không → tạo thiệp trắng.
   */
  async createCard(dto: CreateCardDto, userId: string, summary = false) {
    const slug = await this.generateUniqueSlug(dto.title);

    if (dto.templateId) {
      // ── Tạo từ template — wrapped trong transaction ──────────
      return this.prisma.$transaction(async (tx) => {
        // Lock the template before copying its settings and blocks. A usage count is not an edit.
        const [template] = await tx.$queryRaw<
          {
            background: Prisma.JsonValue;
            canvasWidth: number;
          }[]
        >`
          UPDATE templates SET use_count = use_count + 1
          WHERE id = ${dto.templateId}::uuid AND status = 'published'
          RETURNING background, canvas_width AS "canvasWidth"`;
        if (!template) {
          const exists = await tx.template.findUnique({
            where: { id: dto.templateId },
            select: { id: true },
          });
          if (!exists) throw new NotFoundException('Không tìm thấy template');
          throw new BadRequestException('Template chưa được phát hành');
        }

        const templateBg =
          (template.background as Record<string, Prisma.InputJsonValue>) || {};
        const {
          canvasHeight,
          autoScroll,
          autoScrollSpeed,
          coverPage,
          music,
          ...background
        } = templateBg;

        // Tạo Card kế thừa background + canvasWidth từ template
        const card = await tx.card.create({
          data: {
            userId,
            templateId: dto.templateId,
            slug,
            title: dto.title,
            groomName: dto.groomName,
            brideName: dto.brideName,
            background,
            settings: {
              canvasWidth: template.canvasWidth,
              canvasHeight,
              autoScroll,
              autoScrollSpeed,
              coverPage,
              music,
            },
          },
          select: { id: true },
        });

        await tx.$executeRaw`
          INSERT INTO card_blocks (card_id, source_template_block_id, source_element_id,
            block_type, pos_x, pos_y, width, height, rotation, z_index, content, style, is_locked, updated_at)
          SELECT ${card.id}::uuid, id, source_element_id,
            block_type, pos_x, pos_y, width, height, rotation, z_index, content, style, is_locked, now()
          FROM template_blocks WHERE template_id = ${dto.templateId}::uuid`;
        if (summary) return { id: card.id };
        return tx.card.findUniqueOrThrow({
          where: { id: card.id },
          include: { blocks: { orderBy: { zIndex: 'asc' } } },
        });
      });
    }

    // ── Tạo thiệp trắng (không có template) ──────────────────
    return this.prisma.card.create({
      data: {
        userId,
        slug,
        title: dto.title,
        groomName: dto.groomName,
        brideName: dto.brideName,
        background: { type: 'solid', color: '#ffffff' },
        settings: { canvasWidth: 500, canvasHeight: 2000 },
      },
      include: { blocks: true },
    });
  }

  /**
   * Nhân bản thiệp: clone toàn bộ card + blocks thành thiệp mới.
   * Title mới: "Bản sao của <title gốc>"
   * Slug mới: được sinh unique từ title mới.
   */
  async duplicateCard(cardId: string, userId: string, summary = false) {
    const original = await this.prisma.card.findUnique({
      where: { id: cardId, userId },
      select: { title: true },
    });
    if (!original) throw new NotFoundException('Không tìm thấy thiệp');
    const title = `Bản sao của ${original.title}`;
    const slug = await this.generateUniqueSlug(title);

    // Copy potentially large JSON inside PostgreSQL, keeping the source consistent during the copy.
    return this.prisma.$transaction(async (tx) => {
      const [copy] = await tx.$queryRaw<{ id: string }[]>`
        INSERT INTO cards (user_id, slug, title, groom_name, bride_name, background, settings,
          template_id, status, is_public, updated_at)
        SELECT user_id, ${slug}, ${title}, groom_name, bride_name, background, settings,
          template_id, 'draft', false, now()
        FROM cards WHERE id = ${cardId}::uuid AND user_id = ${userId}::uuid FOR SHARE
        RETURNING id`;
      if (!copy) throw new NotFoundException('Không tìm thấy thiệp');
      await tx.$executeRaw`
        INSERT INTO card_blocks (card_id, block_type, pos_x, pos_y, width, height, rotation, z_index,
          content, style, is_locked, is_visible, source_template_block_id, source_element_id, updated_at)
        SELECT ${copy.id}::uuid, block_type, pos_x, pos_y, width, height, rotation, z_index,
          content, style, is_locked, is_visible, source_template_block_id, source_element_id, now()
        FROM card_blocks WHERE card_id = ${cardId}::uuid`;
      if (summary) return copy;
      return tx.card.findUniqueOrThrow({
        where: { id: copy.id },
        include: { blocks: { orderBy: { zIndex: 'asc' } } },
      });
    });
  }

  /**
   * Lấy danh sách thiệp của user với phân trang và bộ lọc.
   */
  async getUserCards(userId: string, query: QueryCardDto) {
    const {
      status,
      search,
      page = 1,
      limit = 20,
      sortBy = 'updatedAt',
      sortOrder = 'desc',
    } = query;

    const where: Prisma.CardWhereInput = {
      userId,
      ...(status && { status }),
      ...(search && {
        title: { contains: search, mode: 'insensitive' },
      }),
    };

    const pageNumber = Number(page) || 1;
    const limitNumber = Number(limit) || 20;

    const [total, cards] = await this.prisma.$transaction([
      this.prisma.card.count({ where }),
      this.prisma.card.findMany({
        where,
        orderBy: { [sortBy]: sortOrder },
        skip: (pageNumber - 1) * limitNumber,
        take: limitNumber,
        select: {
          id: true,
          slug: true,
          title: true,
          thumbnailUrl: true,
          groomName: true,
          brideName: true,
          status: true,
          isPublic: true,
          viewCount: true,
          publishedAt: true,
          expiresAt: true,
          createdAt: true,
          updatedAt: true,
          templateId: true,
          template: {
            select: {
              thumbnailUrl: true,
            },
          },
          _count: { select: { blocks: true } }, // đếm số block
        },
      }),
    ]);

    return {
      data: cards,
      pagination: {
        total,
        page: pageNumber,
        limit: limitNumber,
        totalPages: Math.ceil(total / limitNumber),
      },
    };
  }

  // Dashboard and publish modal only need metadata.
  async getCardSummary(cardId: string, userId: string) {
    const [summary] = await this.prisma.$queryRaw<object[]>`
      SELECT id, title, slug, status, is_public AS "isPublic", thumbnail_url AS "thumbnailUrl",
        created_at AS "createdAt", updated_at AS "updatedAt",
        jsonb_build_object('description', settings->'description', 'coverImage', settings->'coverImage') AS settings
      FROM cards WHERE id = ${cardId}::uuid AND user_id = ${userId}::uuid`;
    if (!summary) throw new NotFoundException('Không tìm thấy thiệp');
    return summary;
  }

  async getCardById(cardId: string, userId: string) {
    const card = await this.prisma.card.findUnique({
      where: { id: cardId, userId },
      include: { blocks: { orderBy: { zIndex: 'asc' } } },
    });
    if (!card) throw new NotFoundException('Không tìm thấy thiệp');
    if (card.userId !== userId)
      throw new ForbiddenException('Bạn không có quyền xem thiệp này');
    return card;
  }

  /**
   * Xem thiệp công khai qua slug — không cần đăng nhập.
   * Kiểm tra: published + isPublic + chưa hết hạn + mật khẩu (nếu có).
   */
  async getShareMetadata(slug: string) {
    const [result] = await this.prisma.$queryRaw<
      {
        title: string;
        thumbnailUrl: string | null;
        description: string | null;
        coverImage: string | null;
      }[]
    >`
      SELECT title, thumbnail_url AS "thumbnailUrl", settings->>'description' AS description,
        settings->>'coverImage' AS "coverImage"
      FROM cards WHERE slug = ${slug} AND status = 'published' AND is_public
        AND (access_password IS NULL OR access_password = '')
        AND (expires_at IS NULL OR expires_at > now())`;
    if (!result) throw new NotFoundException('Không tìm thấy thiệp công khai');
    return result;
  }

  async getPublicCardBySlug(slug: string, password?: string) {
    // Most invitations are open. Do not fetch their hidden blocks or internal references.
    const readVisible = (access: Prisma.CardWhereInput) =>
      this.prisma.card.findUnique({
        where: {
          slug,
          status: CardStatus.published,
          isPublic: true,
          AND: [
            { OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
            access,
          ],
        },
        select: {
          id: true,
          slug: true,
          title: true,
          groomName: true,
          brideName: true,
          thumbnailUrl: true,
          background: true,
          settings: true,
          blocks: {
            where: { isVisible: true },
            orderBy: { zIndex: 'asc' },
            select: {
              id: true,
              blockType: true,
              content: true,
              style: true,
              posX: true,
              posY: true,
              width: true,
              height: true,
              rotation: true,
              zIndex: true,
              isLocked: true,
            },
          },
        },
      });

    let card = await readVisible({
      OR: [{ accessPassword: null }, { accessPassword: '' }],
    });
    if (!card) {
      const info = await this.prisma.card.findUnique({
        where: { slug, status: CardStatus.published },
        select: {
          id: true,
          accessPassword: true,
          isPublic: true,
          expiresAt: true,
        },
      });
      if (!info) throw new NotFoundException('Không tìm thấy thiệp');
      if (!info.isPublic || (info.expiresAt && info.expiresAt <= new Date()))
        throw new ForbiddenException('Thiệp chưa công khai hoặc đã hết hạn');
      if (!info.accessPassword)
        throw new NotFoundException('Không tìm thấy thiệp');
      if (!password || !(await bcrypt.compare(password, info.accessPassword))) {
        throw new ForbiddenException({
          statusCode: 403,
          code: 'CARD_PASSWORD_REQUIRED',
          message: password
            ? 'Mật khẩu không đúng'
            : 'Thiệp này yêu cầu mật khẩu',
        });
      }
      card = await readVisible({
        id: info.id,
        accessPassword: info.accessPassword,
      });
      if (!card) throw new NotFoundException('Không tìm thấy thiệp');
    }

    // A view must not update the last edit time or reorder the owner's dashboard.
    this.prisma
      .$executeRaw`UPDATE cards SET view_count = view_count + 1 WHERE id = ${card.id}::uuid`.catch(
      () => {},
    );
    return card;
  }

  /**
   * Cập nhật thông tin thiệp.
   * Tự set publishedAt nếu chuyển status sang published lần đầu.
   */
  async updateCard(cardId: string, userId: string, dto: UpdateCardDto) {
    const card = await this.verifyCardOwner(cardId, userId);

    if (dto.slug !== undefined && dto.slug !== card.slug) {
      if (
        !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(dto.slug) ||
        dto.slug.length > 255
      ) {
        throw new BadRequestException(
          'Đường dẫn chỉ dùng chữ không dấu, số và dấu gạch ngang',
        );
      }
      const { isAvailable } = await this.checkSlug(dto.slug, cardId);
      if (!isAvailable)
        throw new BadRequestException('Đường dẫn thiệp đã được sử dụng');
    }

    let hashedPassword: string | undefined;
    if (dto.accessPassword !== undefined) {
      // Nếu truyền chuỗi rỗng → xoá mật khẩu
      hashedPassword =
        dto.accessPassword === ''
          ? undefined
          : await bcrypt.hash(dto.accessPassword, 10);
    }

    // Tự set publishedAt khi publish lần đầu
    const publishedAt =
      dto.status === CardStatus.published && !card.publishedAt
        ? new Date()
        : undefined;

    return this.prisma.$transaction(async (tx) => {
      if (dto.settings !== undefined) {
        await tx.$executeRaw`UPDATE cards SET settings = settings || ${JSON.stringify(dto.settings)}::jsonb,
          updated_at = clock_timestamp() WHERE id = ${cardId}::uuid AND user_id = ${userId}::uuid`;
      }
      return tx.card.update({
        where: { id: cardId },
        data: {
          ...(dto.title !== undefined && { title: dto.title }),
          ...(dto.slug !== undefined && { slug: dto.slug }),
          ...(dto.groomName !== undefined && { groomName: dto.groomName }),
          ...(dto.brideName !== undefined && { brideName: dto.brideName }),
          ...(dto.background !== undefined && {
            background: dto.background,
          }),
          ...(dto.status !== undefined && { status: dto.status }),
          ...(dto.isPublic !== undefined && { isPublic: dto.isPublic }),
          ...(dto.accessPassword !== undefined && {
            accessPassword: hashedPassword ?? null,
          }),
          ...(dto.expiresAt !== undefined && {
            expiresAt: new Date(dto.expiresAt),
          }),
          ...(publishedAt && { publishedAt }),
        },
        select: {
          id: true,
          slug: true,
          title: true,
          status: true,
          isPublic: true,
          updatedAt: true,
        },
      });
    });
  }

  /**
   * Xóa cứng thiệp (cascade xóa luôn CardBlock theo schema).
   * Đề xuất cả 2 cách:
   *   - Soft delete: đổi status → archived (an toàn, khôi phục được)
   *   - Hard delete: xóa khỏi DB luôn (dùng hàm này)
   * FE gọi hàm nào tùy theo nhu cầu.
   */
  async deleteCard(cardId: string, userId: string) {
    await this.verifyCardOwner(cardId, userId);
    await this.prisma.card.delete({ where: { id: cardId } });
    return { message: 'Đã xóa thiệp thành công' };
  }

  /**
   * Soft delete: chuyển thiệp sang archived thay vì xóa cứng.
   */
  async archiveCard(cardId: string, userId: string) {
    await this.verifyCardOwner(cardId, userId);
    return this.prisma.card.update({
      where: { id: cardId },
      data: { status: CardStatus.archived },
    });
  }

  // ============================================================
  // 2. CARD BLOCKS
  // ============================================================

  /**
   * Tạo 1 block mới trên canvas.
   */
  async createBlock(cardId: string, userId: string, dto: CreateCardBlockDto) {
    // Xác thực card thuộc user
    await this.verifyCardOwner(cardId, userId);

    // Tính zIndex tự động nếu không truyền: đặt lên trên cùng hiện tại
    let zIndex = dto.zIndex;
    if (zIndex === undefined || zIndex === 0) {
      const maxBlock = await this.prisma.cardBlock.findFirst({
        where: { cardId },
        orderBy: { zIndex: 'desc' },
      });
      zIndex = maxBlock ? maxBlock.zIndex + 1 : 0;
    }

    return this.prisma.cardBlock.create({
      data: {
        cardId,
        blockType: dto.blockType,
        posX: dto.posX ?? 0,
        posY: dto.posY ?? 0,
        width: dto.width ?? 100,
        height: dto.height ?? 100,
        rotation: dto.rotation ?? 0,
        zIndex,
        content: dto.content ?? {},
        style: dto.style ?? {},
        sourceElementId: dto.sourceElementId,
      },
    });
  }

  /**
   * Cập nhật 1 block (drag, resize, xoay, đổi nội dung...).
   */
  async updateBlock(
    cardId: string,
    blockId: string,
    userId: string,
    dto: UpdateCardBlockDto,
  ) {
    await this.verifyBlockOwner(blockId, cardId, userId);

    return this.prisma.cardBlock.update({
      where: { id: blockId },
      data: {
        ...(dto.posX !== undefined && { posX: dto.posX }),
        ...(dto.posY !== undefined && { posY: dto.posY }),
        ...(dto.width !== undefined && { width: dto.width }),
        ...(dto.height !== undefined && { height: dto.height }),
        ...(dto.rotation !== undefined && { rotation: dto.rotation }),
        ...(dto.zIndex !== undefined && { zIndex: dto.zIndex }),
        ...(dto.content !== undefined && {
          content: dto.content,
        }),
        ...(dto.style !== undefined && {
          style: dto.style,
        }),
        ...(dto.isLocked !== undefined && { isLocked: dto.isLocked }),
        ...(dto.isVisible !== undefined && { isVisible: dto.isVisible }),
      },
    });
  }

  /**
   * Cập nhật nhiều block cùng lúc trong 1 transaction.
   * Dùng cho multi-select drag, paste nhóm, undo-redo hàng loạt.
   */
  async batchUpdateBlocks(
    cardId: string,
    userId: string,
    dto: BatchUpdateBlocksDto,
  ) {
    // Xác thực card thuộc user
    await this.verifyCardOwner(cardId, userId);

    // Xác thực tất cả block đều thuộc card này (tránh IDOR)
    const blockIds = dto.blocks.map((b) => b.id);
    const existingBlocks = await this.prisma.cardBlock.findMany({
      where: { id: { in: blockIds }, cardId },
      select: { id: true },
    });
    if (existingBlocks.length !== blockIds.length) {
      throw new ForbiddenException('Một số block không thuộc thiệp này');
    }

    // Chạy toàn bộ update trong 1 transaction
    return this.prisma.$transaction(
      dto.blocks.map((item) =>
        this.prisma.cardBlock.update({
          where: { id: item.id },
          data: {
            ...(item.posX !== undefined && { posX: item.posX }),
            ...(item.posY !== undefined && { posY: item.posY }),
            ...(item.width !== undefined && { width: item.width }),
            ...(item.height !== undefined && { height: item.height }),
            ...(item.rotation !== undefined && { rotation: item.rotation }),
            ...(item.zIndex !== undefined && { zIndex: item.zIndex }),
            ...(item.content !== undefined && {
              content: item.content,
            }),
            ...(item.style !== undefined && {
              style: item.style,
            }),
            ...(item.isLocked !== undefined && { isLocked: item.isLocked }),
            ...(item.isVisible !== undefined && { isVisible: item.isVisible }),
          },
        }),
      ),
    );
  }

  /**
   * Xóa 1 block khỏi canvas.
   */
  async deleteBlock(cardId: string, blockId: string, userId: string) {
    await this.verifyBlockOwner(blockId, cardId, userId);
    await this.prisma.cardBlock.delete({ where: { id: blockId } });
    return { message: 'Đã xóa block thành công' };
  }

  /**
   * Thay đổi thứ tự lớp (zIndex) của block.
   * action: front/back/forward/backward
   */
  async reorderBlock(
    cardId: string,
    blockId: string,
    userId: string,
    dto: ReorderBlockDto,
  ) {
    const block = await this.verifyBlockOwner(blockId, cardId, userId);

    // Lấy toàn bộ blocks của card, sắp xếp theo zIndex
    const allBlocks = await this.prisma.cardBlock.findMany({
      where: { cardId },
      orderBy: { zIndex: 'asc' },
    });

    const sorted = [...allBlocks];
    const idx = sorted.findIndex((b) => b.id === blockId);
    if (idx === -1) return block;

    let newZIndex: number;

    switch (dto.action) {
      case ReorderAction.FRONT:
        // Đặt lên trên cùng: zIndex = max + 1
        newZIndex = sorted[sorted.length - 1].zIndex + 1;
        break;
      case ReorderAction.BACK:
        // Đặt xuống dưới cùng: zIndex = min - 1 (tối thiểu 0)
        newZIndex = Math.max(0, sorted[0].zIndex - 1);
        break;
      case ReorderAction.FORWARD:
        // Lên 1 lớp: hoán đổi zIndex với block phía trên
        if (idx === sorted.length - 1) return block; // đã trên cùng
        newZIndex = sorted[idx + 1].zIndex;
        await this.prisma.cardBlock.update({
          where: { id: sorted[idx + 1].id },
          data: { zIndex: sorted[idx].zIndex }, // block phía trên xuống
        });
        break;
      case ReorderAction.BACKWARD:
        // Xuống 1 lớp: hoán đổi zIndex với block phía dưới
        if (idx === 0) return block; // đã dưới cùng
        newZIndex = sorted[idx - 1].zIndex;
        await this.prisma.cardBlock.update({
          where: { id: sorted[idx - 1].id },
          data: { zIndex: sorted[idx].zIndex }, // block phía dưới lên
        });
        break;
      default:
        throw new BadRequestException('Action không hợp lệ');
    }

    return this.prisma.cardBlock.update({
      where: { id: blockId },
      data: { zIndex: newZIndex },
    });
  }

  // ============================================================
  // 3. LEGACY FULL CANVAS SAVE
  // ============================================================

  /**
   * Endpoint lưu toàn bộ canvas mỗi 30s.
   * Pattern: FE gửi toàn bộ danh sách blocks hiện tại.
   * Backend sync theo cách:
   *   - Block có id hợp lệ UUID → UPDATE
   *   - Block có id tạm (el-xxx) hoặc không có id → CREATE
   *   - Block có trong DB nhưng không có trong payload → DELETE (đã bị FE xóa)
   * Toàn bộ nằm trong 1 transaction để đảm bảo atomic.
   */
  async saveCanvas(cardId: string, userId: string, dto: SaveCanvasDto) {
    await this.verifyCardOwner(cardId, userId);

    const UUID_REGEX =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    return this.prisma.$transaction(
      async (tx) => {
        // Query 1: lấy existing IDs
        const existingBlocks = await tx.cardBlock.findMany({
          where: { cardId },
          select: { id: true },
        });
        const existingIds = new Set(existingBlocks.map((b) => b.id));

        // Phân loại
        const toUpdate: typeof dto.blocks = [];
        const toCreate: typeof dto.blocks = [];
        const payloadIds = new Set<string>();

        for (const block of dto.blocks) {
          const isUUID = block.id && UUID_REGEX.test(block.id);
          if (isUUID && existingIds.has(block.id!)) {
            payloadIds.add(block.id!);
            toUpdate.push(block);
          } else {
            toCreate.push(block);
          }
        }

        const toDelete = [...existingIds].filter((id) => !payloadIds.has(id));

        // Chạy song song: UPDATE bulk + CREATE bulk + DELETE + UPDATE card
        await Promise.all([
          // Query 2: UPDATE tất cả blocks bằng 1 raw SQL CASE WHEN
          toUpdate.length > 0
            ? tx.$executeRaw`
            UPDATE "card_blocks" SET
              "block_type"  = CASE "id" ${Prisma.join(
                toUpdate.map(
                  (b) =>
                    Prisma.sql`WHEN ${b.id}::uuid THEN ${b.blockType}::"BlockType"`,
                ),
                ' ',
              )} END,
              "pos_x"       = CASE "id" ${Prisma.join(
                toUpdate.map(
                  (b) =>
                    Prisma.sql`WHEN ${b.id}::uuid THEN ${b.posX ?? 0}::float`,
                ),
                ' ',
              )} END,
              "pos_y"       = CASE "id" ${Prisma.join(
                toUpdate.map(
                  (b) =>
                    Prisma.sql`WHEN ${b.id}::uuid THEN ${b.posY ?? 0}::float`,
                ),
                ' ',
              )} END,
              "width"      = CASE "id" ${Prisma.join(
                toUpdate.map(
                  (b) =>
                    Prisma.sql`WHEN ${b.id}::uuid THEN ${b.width ?? 100}::float`,
                ),
                ' ',
              )} END,
              "height"     = CASE "id" ${Prisma.join(
                toUpdate.map(
                  (b) =>
                    Prisma.sql`WHEN ${b.id}::uuid THEN ${b.height ?? 100}::float`,
                ),
                ' ',
              )} END,
              "rotation"   = CASE "id" ${Prisma.join(
                toUpdate.map(
                  (b) =>
                    Prisma.sql`WHEN ${b.id}::uuid THEN ${b.rotation ?? 0}::float`,
                ),
                ' ',
              )} END,
              "z_index"     = CASE "id" ${Prisma.join(
                toUpdate.map(
                  (b) =>
                    Prisma.sql`WHEN ${b.id}::uuid THEN ${b.zIndex ?? 0}::int`,
                ),
                ' ',
              )} END,
              "is_locked"   = CASE "id" ${Prisma.join(
                toUpdate.map(
                  (b) =>
                    Prisma.sql`WHEN ${b.id}::uuid THEN ${b.isLocked ?? false}::boolean`,
                ),
                ' ',
              )} END,
              "is_visible"  = CASE "id" ${Prisma.join(
                toUpdate.map(
                  (b) =>
                    Prisma.sql`WHEN ${b.id}::uuid THEN ${b.isVisible ?? true}::boolean`,
                ),
                ' ',
              )} END,
              "content"    = CASE "id" ${Prisma.join(
                toUpdate.map(
                  (b) =>
                    Prisma.sql`WHEN ${b.id}::uuid THEN ${JSON.stringify(b.content ?? {})}::jsonb`,
                ),
                ' ',
              )} END,
              "style"      = CASE "id" ${Prisma.join(
                toUpdate.map(
                  (b) =>
                    Prisma.sql`WHEN ${b.id}::uuid THEN ${JSON.stringify(b.style ?? {})}::jsonb`,
                ),
                ' ',
              )} END,
              "updated_at"  = now()
            WHERE "id" IN (${Prisma.join(toUpdate.map((b) => Prisma.sql`${b.id}::uuid`))})
              AND "card_id" = ${cardId}::uuid
          `
            : Promise.resolve(),

          // Query 3: CREATE tất cả blocks mới bằng 1 createMany
          toCreate.length > 0
            ? tx.cardBlock.createMany({
                data: toCreate.map((block) => ({
                  cardId,
                  blockType: block.blockType,
                  posX: block.posX ?? 0,
                  posY: block.posY ?? 0,
                  width: block.width ?? 100,
                  height: block.height ?? 100,
                  rotation: block.rotation ?? 0,
                  zIndex: block.zIndex ?? 0,
                  content: block.content ?? {},
                  style: block.style ?? {},
                  isLocked: block.isLocked ?? false,
                  isVisible: block.isVisible ?? true,
                  sourceElementId: block.sourceElementId,
                  sourceTemplateBlockId: block.sourceTemplateBlockId,
                })),
                skipDuplicates: true,
              })
            : Promise.resolve(),

          // Query 4: DELETE blocks đã xóa ở FE
          toDelete.length > 0
            ? tx.cardBlock.deleteMany({
                where: { id: { in: toDelete }, cardId },
              })
            : Promise.resolve(),

          // Query 5: UPDATE card background + settings
          tx.card.update({
            where: { id: cardId },
            data: {
              ...(dto.background !== undefined && {
                background: dto.background,
              }),
              ...(dto.settings !== undefined && {
                settings: dto.settings,
              }),
            },
          }),
        ]);

        // Query 6: trả về kết quả mới nhất
        return tx.card.findUnique({
          where: { id: cardId },
          include: { blocks: { orderBy: { zIndex: 'asc' } } },
        });
      },
      {
        timeout: 10000, // tăng nhẹ cho an toàn, thực tế 6 queries xong rất nhanh
        maxWait: 5000,
      },
    );
  }

  // ============================================================
  // THUMBNAIL
  // ============================================================

  /**
   * Upload thumbnail cho thiệp
   */
  patchCanvas(id: string, userId: string, dto: CanvasPatchDto) {
    return patchCanvas(this.prisma, { kind: 'card', id, userId }, dto);
  }

  async uploadCardThumbnail(
    id: string,
    file: Express.Multer.File,
    userId: string,
  ) {
    const previous = await this.prisma.card.findUnique({
      where: { id, userId },
      select: { thumbnailUrl: true },
    });
    if (!previous) throw new NotFoundException('Không tìm thấy thiệp');

    const asset = await this.assetsService.uploadSystemImage(file, userId);
    const updated = await this.prisma.card.update({
      where: { id, userId },
      data: { thumbnailUrl: asset.url },
      select: { id: true, thumbnailUrl: true },
    });
    if (previous.thumbnailUrl && previous.thumbnailUrl !== asset.url) {
      await this.assetsService.deleteAssetByUrlSafe(
        previous.thumbnailUrl,
        userId,
      );
    }
    return updated;
  }

  // ==========================================
  // ADMIN METHODS
  // ==========================================

  async getAdminCards(query: any) {
    const { search, status, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const where: any = {
      user: { role: { not: 'admin' } },
    };
    if (search) {
      where.AND = [
        {
          OR: [
            { title: { contains: search, mode: 'insensitive' } },
            { user: { email: { contains: search, mode: 'insensitive' } } },
            { user: { fullName: { contains: search, mode: 'insensitive' } } },
          ],
        },
      ];
    }
    if (status && status !== 'all') {
      where.status = status;
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.card.findMany({
        where,
        skip: Number(skip),
        take: Number(limit),
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          title: true,
          slug: true,
          status: true,
          isPublic: true,
          viewCount: true,
          createdAt: true,
          user: { select: { email: true, fullName: true } },
        },
      }),
      this.prisma.card.count({ where }),
    ]);

    return {
      data: items,
      pagination: {
        total,
        page: Number(page),
        limit: Number(limit),
        totalPages: Math.ceil(total / Number(limit)),
      },
    };
  }

  async updateCardVisibility(id: string, isPublic: boolean) {
    const card = await this.prisma.card.findUnique({ where: { id } });
    if (!card) throw new NotFoundException('Card not found');

    return this.prisma.card.update({
      where: { id },
      data: { isPublic: isPublic === true || String(isPublic) === 'true' },
    });
  }

  async deleteAdminCard(id: string) {
    const card = await this.prisma.card.findUnique({ where: { id } });
    if (!card) throw new NotFoundException('Card not found');

    await this.prisma.card.delete({ where: { id } });
    return { message: 'Xóa thiệp thành công' };
  }
}
