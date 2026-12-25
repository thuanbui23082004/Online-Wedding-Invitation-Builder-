import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { CanvasBlockDto } from './cards/dto/save-canvas.dto';

class BlockPatch extends CanvasBlockDto {
  @IsUUID()
  declare id: string;

  @IsOptional()
  @IsBoolean()
  create?: boolean;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  unset?: string[];
}

export class CanvasPatchDto {
  @IsArray()
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => BlockPatch)
  blocks: BlockPatch[];

  @IsArray()
  @IsUUID(undefined, { each: true })
  removed: string[];

  @IsOptional()
  @IsObject()
  background?: object;

  @IsOptional()
  @IsObject()
  settings?: object;

  @IsOptional()
  @IsObject()
  coverPage?: object;

  @IsOptional()
  @IsNumber()
  @Min(1)
  canvasWidth?: number;
}

export const canvasPipe = new ValidationPipe({
  whitelist: true,
  transform: true,
});

type Target =
  | { kind: 'card'; id: string; userId: string }
  | { kind: 'template'; id: string };

// Avoid reading or returning the existing JSON, especially inline photos from older cards.
function mergeSettings(column: Prisma.Sql, patch: CanvasPatchDto) {
  const base = patch.settings
    ? Prisma.sql`${column} || ${JSON.stringify(patch.settings)}::jsonb`
    : column;
  if (!patch.coverPage) return base;
  return Prisma.sql`jsonb_set(${base}, '{coverPage}',
    COALESCE(NULLIF(${column}->'coverPage', 'null'::jsonb), '{}'::jsonb)
    || ${JSON.stringify(patch.coverPage)}::jsonb)`;
}

export function patchCanvas(
  db: PrismaClient,
  target: Target,
  dto: CanvasPatchDto,
) {
  const { id } = target;
  const ids = [...dto.removed, ...dto.blocks.map((block) => block.id)];
  if (
    ids.some((value) => !value) ||
    new Set(ids.map((v) => v.toLowerCase())).size !== ids.length
  ) {
    throw new BadRequestException('ID phần tử bị thiếu hoặc trùng lặp');
  }

  const isCard = target.kind === 'card';
  const table = isCard ? Prisma.sql`card_blocks` : Prisma.sql`template_blocks`;
  const foreignKey = isCard ? Prisma.sql`card_id` : Prisma.sql`template_id`;
  const creates = dto.blocks.filter((b) => b.create);
  const updates = dto.blocks.filter((b) => !b.create);

  return db.$transaction(async (tx) => {
    // Lock and authorize the parent before writing any blocks. Omitted fields are untouched.
    const fields = [Prisma.sql`updated_at = clock_timestamp()`];
    if (target.kind === 'card') {
      if (dto.background)
        fields.push(
          Prisma.sql`background = background || ${JSON.stringify(dto.background)}::jsonb`,
        );
      if (dto.settings || dto.coverPage)
        fields.push(
          Prisma.sql`settings = ${mergeSettings(Prisma.sql`settings`, dto)}`,
        );
      const found = await tx.$executeRaw`UPDATE cards SET ${Prisma.join(fields)}
        WHERE id = ${id}::uuid AND user_id = ${target.userId}::uuid`;
      if (!found) throw new NotFoundException('Không tìm thấy thiệp');
    } else {
      if (dto.canvasWidth)
        fields.push(Prisma.sql`canvas_width = ${dto.canvasWidth}`);
      if (dto.background || dto.settings || dto.coverPage) {
        const background = dto.background
          ? Prisma.sql`background || ${JSON.stringify(dto.background)}::jsonb`
          : Prisma.sql`background`;
        fields.push(
          Prisma.sql`background = ${mergeSettings(Prisma.sql`(${background})`, dto)}`,
        );
      }
      const found =
        await tx.$executeRaw`UPDATE templates SET ${Prisma.join(fields)} WHERE id = ${id}::uuid`;
      if (!found) throw new NotFoundException('Không tìm thấy mẫu');
    }

    if (dto.removed.length) {
      const where = { id: { in: dto.removed } };
      if (isCard)
        await tx.cardBlock.deleteMany({ where: { ...where, cardId: id } });
      else
        await tx.templateBlock.deleteMany({
          where: { ...where, templateId: id },
        });
    }

    if (creates.length) {
      // Stable client UUIDs make a retry after a lost response idempotent.
      const data = creates.map((b) => ({
        id: b.id,
        blockType: b.blockType,
        posX: b.posX ?? 0,
        posY: b.posY ?? 0,
        width: b.width ?? 100,
        height: b.height ?? 100,
        rotation: b.rotation ?? 0,
        zIndex: b.zIndex ?? 0,
        content: b.content ?? {},
        style: b.style ?? {},
        isLocked: b.isLocked ?? false,
      }));
      const result = isCard
        ? await tx.cardBlock.createMany({
            data: data.map((b) => ({ ...b, cardId: id })),
            skipDuplicates: true,
          })
        : await tx.templateBlock.createMany({
            data: data.map((b) => ({ ...b, templateId: id })),
            skipDuplicates: true,
          });
      if (result.count !== data.length) {
        const where = { id: { in: data.map((b) => b.id) } };
        const count = isCard
          ? await tx.cardBlock.count({ where: { ...where, cardId: id } })
          : await tx.templateBlock.count({
              where: { ...where, templateId: id },
            });
        if (count !== data.length)
          throw new ConflictException('ID phần tử đã tồn tại');
      }
    }

    if (updates.length) {
      const count = await tx.$executeRaw`
        UPDATE ${table} AS b SET
          pos_x = COALESCE(p."posX", b.pos_x), pos_y = COALESCE(p."posY", b.pos_y),
          width = COALESCE(p.width, b.width), height = COALESCE(p.height, b.height),
          rotation = COALESCE(p.rotation, b.rotation), z_index = COALESCE(p."zIndex", b.z_index),
          is_locked = COALESCE(p."isLocked", b.is_locked),
          content = CASE WHEN p.content IS NULL AND p.unset IS NULL THEN b.content
            ELSE (b.content || COALESCE(p.content, '{}'::jsonb)) - COALESCE(p.unset, '{}'::text[]) END,
          style = COALESCE(p.style, b.style), updated_at = clock_timestamp()
        FROM jsonb_to_recordset(${JSON.stringify(updates)}::jsonb) AS p(
          id uuid, "posX" float8, "posY" float8, width float8, height float8,
          rotation float8, "zIndex" int, "isLocked" boolean, content jsonb, unset text[], style jsonb)
        WHERE b.id = p.id AND b.${foreignKey} = ${id}::uuid`;
      if (count !== updates.length)
        throw new ConflictException('Phần tử đã bị xóa hoặc thay đổi');
    }
    return { saved: true };
  });
}
