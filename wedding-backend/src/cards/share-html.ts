interface ShareMetadata {
  title: string;
  coverImage: string | null;
  thumbnailUrl: string | null;
  description: string | null;
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

export function shareHtml(slug: string, card: ShareMetadata) {
  const title = escapeHtml(card.title || 'Thiệp Cưới');
  const desc = escapeHtml(
    card.description ||
      'Trân trọng kính mời quý khách đến dự tiệc cưới của chúng tôi.',
  );
  const img = escapeHtml(card.coverImage || card.thumbnailUrl || '');
  const frontendUrl = (
    process.env.FRONTEND_URL || 'http://localhost:5173'
  ).replace(/\/$/, '');
  const path = encodeURIComponent(slug);
  return `
<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <meta property="og:title" content="${title}" />
  <meta property="og:description" content="${desc}" />
  <meta property="og:image" content="${img}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${frontendUrl}/share/${path}" />
  <meta name="twitter:card" content="summary_large_image">
  <title>${title}</title>
</head>
<body>
  <script>window.location.href = "${frontendUrl}/view/${path}";</script>
</body>
</html>
  `;
}
