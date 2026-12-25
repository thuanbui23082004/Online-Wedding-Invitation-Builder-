import { RsvpsService } from '../src/rsvps/rsvps.service';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../src/prisma/prisma.service';
import { CardsService } from '../src/cards/cards.service';
import { AssetsService } from '../src/assets/assets.service';
import { CanvasPatchDto, canvasPipe, patchCanvas } from '../src/canvas-patch';

const url = process.env.CANVAS_TEST_DATABASE_URL;
const integration = url ? describe : describe.skip;

integration('Canvas patches on a dedicated PostgreSQL test database', () => {
  const db = new PrismaService(url ? { datasourceUrl: url } : undefined);
  const userId = randomUUID();
  const card = { kind: 'card', id: randomUUID(), userId } as const;
  const template = { kind: 'template', id: randomUUID() } as const;

  async function save(target: typeof card | typeof template, body: object) {
    const patch = await canvasPipe.transform(body, {
      type: 'body',
      metatype: CanvasPatchDto,
    });
    return patchCanvas(db, target, patch);
  }

  beforeAll(async () => {
    await db.user.create({ data: { id: userId } });
    await db.card.create({
      data: {
        id: card.id,
        slug: card.id,
        userId,
        title: 'Test',
        settings: { description: 'Keep', coverPage: { date: 'Keep' } },
      },
    });
    await db.template.create({
      data: {
        id: template.id,
        slug: template.id,
        name: 'Test',
        background: { color: 'red', coverPage: { date: 'Keep' } },
      },
    });
  });

  afterAll(async () => {
    await db.card.deleteMany({ where: { id: card.id } });
    await db.template.deleteMany({ where: { id: template.id } });
    await db.user.deleteMany({ where: { id: userId } });
    await db.$disconnect();
  });

  it('saves wishes and attendance once and sums the number of guests per side', async () => {
    const id = randomUUID();
    const responses = new RsvpsService(db);
    const cards = new CardsService(db, {} as AssetsService);
    const payload = {
      submissionId: randomUUID(),
      guestName: 'Khách mời',
      message: 'Chúc mừng!',
      side: 'both' as const,
      entries: [
        { side: 'groom' as const, attending: 'yes' as const },
        { side: 'bride' as const, attending: 'no' as const },
      ],
    };
    await db.card.create({ data: { id, slug: id, title: 'RSVP', userId } });
    try {
      await expect(responses.respond(id, payload)).rejects.toMatchObject({
        status: 404,
      });
      await db.card.update({
        where: { id },
        data: { status: 'published', isPublic: true },
      });
      await expect(
        responses.respond(id, {
          ...payload,
          entries: [payload.entries[0], payload.entries[0]],
        }),
      ).rejects.toMatchObject({ status: 400 });
      await Promise.all([
        responses.respond(id, payload),
        responses.respond(id, payload),
      ]);
      await expect(cards.getCardStats(id, userId)).resolves.toMatchObject({
        totalRsvps: 2,
        totalWishes: 1,
        attendingGroom: 1,
        attendingBride: 0,
        notAttending: 1,
        totalAttendees: 1,
      });
      await responses.respond(id, {
        ...payload,
        submissionId: randomUUID(),
        side: 'none',
        entries: [{ side: 'none', attending: 'yes' }],
      });
      await responses.submitRsvp(id, {
        attending: 'yes',
        side: 'bride',
        numAttendees: 3,
      });
      await expect(cards.getCardStats(id, userId)).resolves.toMatchObject({
        totalRsvps: 4,
        totalWishes: 2,
        attendingGroom: 1,
        attendingBride: 3,
        notAttending: 1,
        totalAttendees: 5,
      });
      await db.card.update({ where: { id }, data: { expiresAt: new Date(0) } });
      await expect(
        responses.submitRsvp(id, { attending: 'yes' }),
      ).rejects.toMatchObject({ status: 404 });
    } finally {
      await db.card.deleteMany({ where: { id } });
    }
  });

  it('preserves unrelated JSON, supports retries, unset, deletion and undo', async () => {
    const id = randomUUID();
    const block = {
      id,
      blockType: 'image',
      create: true,
      content: { src: 'photo', galleryImages: ['a'] },
    };
    const initial = { blocks: [block], removed: [] };
    expect(await save(card, initial)).toEqual({ saved: true });
    await save(card, initial);
    await save(card, {
      blocks: [
        {
          id,
          blockType: 'image',
          posX: 42,
          content: { alt: 'new' },
          unset: ['galleryImages'],
        },
      ],
      settings: { music: null },
      coverPage: { groomName: 'A' },
      removed: [],
    });
    const result = await db.card.findUniqueOrThrow({
      where: { id: card.id },
      include: { blocks: true },
    });
    expect(result.blocks).toHaveLength(1);
    expect(result.blocks[0].content).toEqual({ src: 'photo', alt: 'new' });
    expect(result.blocks[0].posX).toBe(42);
    expect(result.settings).toEqual({
      description: 'Keep',
      coverPage: { date: 'Keep', groomName: 'A' },
      music: null,
    });
    await save(card, { blocks: [], removed: [id] });
    expect(await db.cardBlock.findUnique({ where: { id } })).toBeNull();
    await save(card, initial);
    expect(await db.cardBlock.count({ where: { cardId: card.id } })).toBe(1);
  });

  it('rejects invalid IDs, enforces ownership and rolls back incomplete changes', async () => {
    const patch = {
      blocks: [],
      removed: [],
      settings: { description: 'Changed' },
    };
    await expect(
      save({ ...card, userId: randomUUID() }, patch),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      save(card, { ...patch, blocks: [{ id: 'bad', blockType: 'text' }] }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      save(card, {
        ...patch,
        blocks: [{ id: randomUUID(), blockType: 'text' }],
      }),
    ).rejects.toMatchObject({ status: 409 });
    const result = await db.card.findUniqueOrThrow({ where: { id: card.id } });
    expect(result.settings).toMatchObject({ description: 'Keep' });
  });

  it('publishes metadata without overwriting editor settings or reading all blocks', async () => {
    const cards = new CardsService(db, {} as AssetsService);
    const updated = await cards.updateCard(card.id, userId, {
      slug: 'test-' + card.id,
      status: 'published',
      settings: { description: 'Metadata' },
    });
    expect(updated.slug).toBe('test-' + card.id);
    expect(await cards.getShareMetadata(updated.slug)).toMatchObject({
      description: 'Metadata',
    });
    const summary = await cards.getCardSummary(card.id, userId);
    expect(summary).toMatchObject({ settings: { description: 'Metadata' } });
    expect(summary).not.toHaveProperty('blocks');
    expect(summary).not.toHaveProperty('settings.coverPage');
    const result = await db.card.findUniqueOrThrow({ where: { id: card.id } });
    expect(result.settings).toMatchObject({ coverPage: { date: 'Keep' } });
  });

  it('copies template and card blocks in the database and supports compact responses', async () => {
    const source = randomUUID();
    const cards = new CardsService(db, {} as AssetsService);
    const title = 'Thiệp Đẹp ' + randomUUID();
    const content = { src: 'x'.repeat(250000) };
    await db.template.create({
      data: {
        id: source,
        slug: source,
        name: source,
        status: 'published',
        background: { canvasHeight: 1760, autoScroll: true, color: 'blue' },
        blocks: {
          create: [{ blockType: 'image', isLocked: true, content, posX: 10 }],
        },
      },
    });
    try {
      const result = await cards.createCard(
        { title, templateId: source },
        userId,
        true,
      );
      expect(Object.keys(result)).toEqual(['id']);
      const first = await cards.getCardById(result.id, userId);
      expect(first.slug).toMatch(/^thiep-dep-/);
      expect(first.settings).toMatchObject({
        canvasHeight: 1760,
        autoScroll: true,
      });
      expect(first.background).toMatchObject({ color: 'blue' });
      expect(first.blocks[0].content).toEqual(content);
      await db.cardBlock.update({
        where: { id: first.blocks[0].id },
        data: { isVisible: false },
      });
      const copy = await cards.duplicateCard(result.id, userId, true);
      expect(Object.keys(copy)).toEqual(['id']);
      const second = await cards.getCardById(copy.id, userId);
      expect(second.blocks[0].id).not.toEqual(first.blocks[0].id);
      expect(second.blocks[0]).toMatchObject({
        isLocked: true,
        isVisible: false,
        posX: 10,
        content,
      });
      expect(second).toMatchObject({ status: 'draft', isPublic: false });
      expect(
        (await db.template.findUniqueOrThrow({ where: { id: source } }))
          .useCount,
      ).toBe(1);
    } finally {
      await db.card.deleteMany({ where: { templateId: source, userId } });
      await db.template.deleteMany({ where: { id: source } });
    }
  });

  it('opens only visible blocks and records views without changing the edit date', async () => {
    const id = randomUUID();
    const cards = new CardsService(db, {} as AssetsService);
    await db.card.create({
      data: {
        id,
        slug: id,
        title: 'Test',
        userId,
        blocks: {
          create: [
            { blockType: 'text', isVisible: false },
            { blockType: 'shape' },
          ],
        },
      },
    });
    try {
      await expect(cards.getPublicCardBySlug(id)).rejects.toMatchObject({
        status: 404,
      });
      const published = await cards.updateCard(id, userId, {
        status: 'published',
        accessPassword: 'sample-pass',
      });
      await expect(cards.getPublicCardBySlug(id)).rejects.toMatchObject({
        status: 403,
      });
      await expect(
        cards.getPublicCardBySlug(id, 'wrong'),
      ).rejects.toMatchObject({ status: 403 });
      const result = await cards.getPublicCardBySlug(id, 'sample-pass');
      expect(result.blocks).toHaveLength(1);
      expect(result.blocks[0].blockType).toEqual('shape');
      expect(result).not.toHaveProperty('accessPassword');
      for (let i = 0; i < 20; i++) {
        const viewed = await db.card.findUniqueOrThrow({ where: { id } });
        if (viewed.viewCount === 1) {
          expect(viewed.updatedAt).toEqual(published.updatedAt);
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      throw Error('Expected a single successful view');
    } finally {
      await db.card.deleteMany({ where: { id } });
    }
  });

  it('keeps template block IDs and merges settings into the template background', async () => {
    const id = randomUUID();
    await save(template, {
      blocks: [
        { id, blockType: 'text', create: true, content: { content: 'A' } },
      ],
      removed: [],
    });
    await save(template, {
      blocks: [{ id, blockType: 'text', posY: 25 }],
      removed: [],
      canvasWidth: 499,
      settings: { autoScroll: true },
      background: { type: 'solid' },
      coverPage: { groomName: 'B' },
    });
    const result = await db.template.findUniqueOrThrow({
      where: { id: template.id },
      include: { blocks: true },
    });
    expect(result.canvasWidth).toBe(499);
    expect(result.background).toEqual({
      autoScroll: true,
      type: 'solid',
      color: 'red',
      coverPage: { date: 'Keep', groomName: 'B' },
    });
    expect(result.blocks[0]).toMatchObject({
      id,
      posY: 25,
      content: { content: 'A' },
    });
  });
});
