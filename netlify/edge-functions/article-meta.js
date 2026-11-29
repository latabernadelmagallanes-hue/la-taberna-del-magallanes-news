const DEFAULT_SUPABASE_URL = 'https://jwizuyoipoymqzvuirnb.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imp3aXp1eW9pcG95bXF6dnVpcm5iIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIxMTU5ODMsImV4cCI6MjEwNzY5MTk4M30.zJCH7t3FkmyNAwxnt6pMGFB-leiANwgdt0QA6wwVMtU';
const DEFAULT_OG_IMAGE = 'https://images.unsplash.com/photo-1508098682722-e99c43a406b2?w=1200&h=630&fit=crop';

function escapeAttr(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&')
    .replace(/"/g, '"')
    .replace(/'/g, ''')
    .replace(/</g, '<')
    .replace(/>/g, '>');
}

function stripHtml(html) {
  if (!html) return '';
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeNoscriptHtml(html) {
  if (!html) return '';
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
}

function crearSlug(texto = '', id) {
  const limpio = String(texto)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 65);
  return limpio ? `${id}-${limpio}` : `articulo-${id}`;
}

export default async (request, context) => {
  const url = new URL(request.url);
  const articleId = url.searchParams.get('article');

  if (!articleId || !/^\d+$/.test(articleId)) {
    return context.next();
  }

  const supabaseUrl =
    (typeof Netlify !== 'undefined' && Netlify.env?.get('SUPABASE_URL')) ||
    (typeof Deno !== 'undefined' && Deno.env?.get('SUPABASE_URL')) ||
    DEFAULT_SUPABASE_URL;

  const supabaseAnonKey =
    (typeof Netlify !== 'undefined' && Netlify.env?.get('SUPABASE_ANON_KEY')) ||
    (typeof Deno !== 'undefined' && Deno.env?.get('SUPABASE_ANON_KEY')) ||
    DEFAULT_SUPABASE_ANON_KEY;

  const [response, apiRes] = await Promise.all([
    context.next(),
    fetch(
      `${supabaseUrl}/rest/v1/articles?id=eq.${encodeURIComponent(articleId)}&select=id,title,lead,content,image_url,author,type,created_at`,
      {
        headers: {
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${supabaseAnonKey}`,
          Accept: 'application/json'
        }
      }
    ).catch(() => null)
  ]);

  if (!apiRes || !apiRes.ok) {
    return response;
  }

  const rows = await apiRes.json().catch(() => []);
  const article = Array.isArray(rows) ? rows[0] : null;
  if (!article) {
    return response;
  }

  let html = await response.text();

  const rawTitle = article.title || 'Crónica';
  const titleAttr = escapeAttr(`${rawTitle} · La Taberna del Magallanes News`);
  const plainBody = stripHtml(article.content);
  const descriptionAttr = escapeAttr((article.lead || plainBody).slice(0, 200));
  const imageAttr = escapeAttr(
    article.image_url && /^https?:\/\//i.test(article.image_url)
      ? article.image_url
      : DEFAULT_OG_IMAGE
  );

  const slug = crearSlug(article.title, article.id);
  const canonicalAttr = escapeAttr(`${url.origin}/articulos/${slug}.html`);

  const metaTags = [
    `<meta name="description" content="${descriptionAttr}">`,
    `<link rel="canonical" href="${canonicalAttr}">`,
    `<meta property="og:type" content="article">`,
    `<meta property="og:site_name" content="La Taberna del Magallanes News">`,
    `<meta property="og:title" content="${titleAttr}">`,
    `<meta property="og:description" content="${descriptionAttr}">`,
    `<meta property="og:url" content="${canonicalAttr}">`,
    `<meta property="og:image" content="${imageAttr}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${titleAttr}">`,
    `<meta name="twitter:description" content="${descriptionAttr}">`,
    `<meta name="twitter:image" content="${imageAttr}">`
  ].join('\n');

  if (/<title>[\s\S]*?<\/title>/i.test(html)) {
    html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${titleAttr}</title>`);
  }

  if (/<meta\s+name=["']description["'][^>]*>/i.test(html)) {
    html = html.replace(/<meta\s+name=["']description["'][^>]*>/i, metaTags);
  } else if (/<\/head>/i.test(html)) {
    html = html.replace(/<\/head>/i, `${metaTags}\n</head>`);
  }

  const noscriptArticle = `
<noscript>
  <article style="max-width:800px;margin:2rem auto;padding:1.5rem;font-family:Georgia,serif;">
    <h1>${escapeAttr(rawTitle)}</h1>
    <p><strong>${escapeAttr(article.author || 'Lic. Luis Aponte')}</strong></p>
    ${article.lead ? `<p><em>${escapeAttr(article.lead)}</em></p>` : ''}
    <div>${sanitizeNoscriptHtml(article.content)}</div>
  </article>
</noscript>`;

  if (/<\/body>/i.test(html)) {
    html = html.replace(/<\/body>/i, `${noscriptArticle}\n</body>`);
  }

  const headers = new Headers(response.headers);
  headers.set('content-type', 'text/html; charset=utf-8');

  return new Response(html, {
    status: response.status,
    headers
  });
};

export const config = {
  path: ['/', '/index.html']
};
