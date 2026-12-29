/**
 * generate-blog-pages.js
 *
 * Build-time static blog generation for nep.SOP.
 *
 * - Fetches published blogs from Supabase (needs SUPABASE_URL + SUPABASE_PUBLISHABLE_KEY).
 * - Generates a fully server-rendered static page at blogs/<slug>.html for every
 *   published article, so crawlers and AI agents can read article content without
 *   executing JavaScript (the JS-rendered blog.html?id= view remains as a fallback).
 * - Regenerates sitemap.xml (static pages + blog article URLs, with article dates when available).
 * - Regenerates llms.txt with a machine-readable overview and article links.
 *
 * If Supabase env vars are missing (e.g. local dev without .env), blog generation
 * uses the checked-in article manifest and static pages.
 *
 * Usage: node generate-blog-pages.js   (also invoked by build.js)
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
require('dotenv').config();

const ROOT = __dirname;
const SITE_URL = 'https://nepsop.com.np';
const LOGO_URL = `${SITE_URL}/assets/img/neop.sop.png`;

const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY || '';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function log(msg) {
  console.log(`[blog-gen] ${msg}`);
}

function slugify(title) {
  return String(title || '')
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

function isoDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '';
  return d.toISOString();
}

function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function scriptJson(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

function stripHtml(html) {
  return String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isIndexableBlog(blog) {
  const title = String(blog.title || '').trim();
  const slug = String(blog.slug || slugify(title)).trim();
  const excerpt = stripHtml(blog.excerpt);
  const contentText = stripHtml(blog.content);

  if (/^(test|demo|sample)\b/i.test(title)) return false;
  if (/^(test|demo|sample)[-_]/i.test(slug)) return false;
  if (title.length < 15 || excerpt.length < 30) return false;
  if (contentText.length < 500) return false;

  return true;
}

function readingTime(blog) {
  const words = `${blog.title || ''} ${blog.excerpt || ''} ${blog.content || ''}`
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return `${Math.max(2, Math.ceil(words / 180))} min read`;
}

function detectCategory(blog) {
  const haystack = `${blog.title || ''} ${blog.excerpt || ''} ${blog.content || ''}`.toLowerCase();
  if (/statement of purpose|sop writing|personal statement|sop/.test(haystack)) return 'SOP Writing';
  if (/study abroad|university|admission|application|international student|study/.test(haystack)) return 'Study Abroad';
  if (/visa|immigration|migration/.test(haystack)) return 'Visa Guide';
  if (/australia|canada|usa|uk|germany|malta|dependent|destination/.test(haystack)) return 'Destinations';
  return 'Tips & Guides';
}

// ---------------------------------------------------------------------------
// Static sitemap entries (public, indexable pages)
// ---------------------------------------------------------------------------

const STATIC_PAGES = [
  'index.html',
  'sop-writing-nepal.html',
  'relationship-history-timeline.html',
  'australia-sop.html',
  'canada-sop.html',
  'usa-sop.html',
  'uk-sop.html',
  'germany-sop.html',
  'malta-sop.html',
  'dependent-visa-sop.html',
  'why-choose-nepsop.html',
  'experienced-sop-writers.html',
  'multi-country-sop-expertise.html',
  'plagiarism-free-sop-writing.html',
  '100-personalized-sop-writing.html',
  'sop-revisions.html',
  'sop-customer-support.html',
  'contact.html',
  'blogs.html',
];

// ---------------------------------------------------------------------------
// Static blog page generation
// ---------------------------------------------------------------------------

async function prepareFeaturedImage(blog, slug, mediaDir) {
  const source = blog.featured_image || '';
  if (!source) return {};
  const inline = /^data:image\/(?:png|jpe?g|webp|gif|avif);base64,([A-Za-z0-9+/=\s]+)$/i.exec(source);
  if (inline) {
    const filename = `${slug}.webp`;
    const image = await sharp(Buffer.from(inline[1], 'base64'))
      .rotate()
      .resize({ width: 1440, withoutEnlargement: true })
      .webp({ quality: 82 })
      .toFile(path.join(mediaDir, filename));
    return {
      url: `/blogs/media/${encodeURIComponent(filename)}`,
      width: image.width,
      height: image.height,
      filename,
    };
  }

  const url = new URL(source, SITE_URL);
  return /^https?:$/.test(url.protocol) ? { url: url.href } : {};
}

function generateBlogPage(blog, slug, featured) {
  const url = `${SITE_URL}/blogs/${encodeURIComponent(slug)}.html`;
  const title = blog.title || 'Blog | nep.SOP';
  const description = stripHtml(blog.excerpt || '').slice(0, 155) || `${title} — insights from nep.SOP, Nepal's SOP writing agency.`;
  const category = detectCategory(blog);
  const author = blog.author || 'nep.SOP Team';
  const published = isoDate(blog.published_at || blog.created_at);
  const updated = isoDate(blog.updated_at || blog.published_at || blog.created_at);
  const publishedFmt = formatDate(blog.published_at || blog.created_at);
  const updatedFmt = formatDate(blog.updated_at || blog.published_at || blog.created_at);
  const image = featured.url ? new URL(featured.url, SITE_URL).href : LOGO_URL;
  const authorType = /^(nep[.]?sop)(?: team)?$/i.test(author.trim()) ? 'Organization' : 'Person';
  const readTime = readingTime(blog);
  const isAustraliaDependentGuide = title.startsWith('Navigating Australia’s Student Dependent Visa Restrictions:');
  let content = (blog.content || '').replace(
    /^\s*<h1\b[^>]*>([\s\S]*?)<\/h1>/i,
    (heading, text) => stripHtml(text) === title ? '' : heading
  ).replace(/<(\/?)[Hh]1\b/g, '<$1h2');
  if (isAustraliaDependentGuide) content = content.replace(/<(\/?)h4\b/gi, '<$1h2');

  // Build from the blog.html template so the design stays pixel-consistent.
  const template = fs.readFileSync(path.join(ROOT, 'blog.html'), 'utf8');

  let html = template;

  const seoTitle = isAustraliaDependentGuide
    ? 'Australia Dependent Visa Rules in 2026'
    : title;

  // -- head meta -------------------------------------------------------------
  html = html.replace(
    /<title>[\s\S]*?<\/title>/,
    () => `<title>${escapeHtml(seoTitle)} | nep.SOP Blog</title>`
  );
  html = html.replace(
    /<meta name="description" content="[^"]*">/,
    () => `<meta name="description" content="${escapeHtml(description)}">`
  );
  html = html.replace(
    /<link rel="canonical" href="[^"]*">/,
    `<link rel="canonical" href="${url}">`
  );
  html = html.replace(
    /<meta name="robots" content="[^"]*">/,
    `<meta name="robots" content="index, follow, max-image-preview:large">`
  );
  html = html.replace(
    /<meta property="og:url" content="[^"]*">/,
    `<meta property="og:url" content="${url}">`
  );
  html = html.replace(
    /<meta property="og:title" content="[^"]*">/,
    () => `<meta property="og:title" content="${escapeHtml(title)}">`
  );
  html = html.replace(
    /<meta property="og:description" content="[^"]*">/,
    () => `<meta property="og:description" content="${escapeHtml(description)}">`
  );
  html = html.replace(
    /<meta property="og:image" content="[^"]*">/,
    () => `<meta property="og:image" content="${escapeHtml(image)}">`
  );
  html = html.replace(
    /<meta name="twitter:title" content="[^"]*">/,
    () => `<meta name="twitter:title" content="${escapeHtml(title)}">`
  );
  html = html.replace(
    /<meta name="twitter:description" content="[^"]*">/,
    () => `<meta name="twitter:description" content="${escapeHtml(description)}">`
  );
  html = html.replace(
    /<meta name="twitter:image" content="[^"]*">/,
    () => `<meta name="twitter:image" content="${escapeHtml(image)}">`
  );

  html = html.replace('property="og:type" content="website"', 'property="og:type" content="article"');

  // -- JSON-LD: BlogPosting + BreadcrumbList ---------------------------------
  const jsonLd = `
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    "headline": ${scriptJson(title)},
    "description": ${scriptJson(description)},
    "image": ${scriptJson(image)},
    ${published ? `"datePublished": ${scriptJson(published)},` : ''}
    ${updated ? `"dateModified": ${scriptJson(updated)},` : ''}
    "inLanguage": "en",
    "articleSection": ${scriptJson(category)},
    "author": { "@type": ${scriptJson(authorType)}, "name": ${scriptJson(author)} },
    "publisher": {
      "@type": "Organization",
      "@id": "${SITE_URL}/#organization",
      "name": "nep.SOP",
      "logo": { "@type": "ImageObject", "url": ${scriptJson(LOGO_URL)} }
    },
    "mainEntityOfPage": ${scriptJson(url)},
    "wordCount": ${String(content.replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).length)}
  }
  </script>
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": [
      { "@type": "ListItem", "position": 1, "name": "Home", "item": "${SITE_URL}/" },
      { "@type": "ListItem", "position": 2, "name": "Blog", "item": "${SITE_URL}/blogs.html" },
      { "@type": "ListItem", "position": 3, "name": ${scriptJson(title)}, "item": ${scriptJson(url)} }
    ]
  }
  </script>
  `;
  html = html.replace('<!-- Google Analytics 4 (GA4) -->', () => jsonLd.trim() + '\n\n  <!-- Google Analytics 4 (GA4) -->');

  // -- breadcrumb -------------------------------------------------------------
  html = html.replace(
    /<span id="breadcrumbTitle">[\s\S]*?<\/span>/,
    () => `<span>${escapeHtml(title)}</span>`
  );

  // -- article body -----------------------------------------------------------
  const dimensions = featured.width ? ` width="${featured.width}" height="${featured.height}"` : '';
  const featuredImage = featured.url
    ? `<div class="blog-detail-featured-wrap"><img src="${escapeHtml(featured.url)}" alt="${escapeHtml(title)}" class="blog-detail-featured-img"${dimensions} loading="lazy"></div>`
    : '';
  const officialGuidance = isAustraliaDependentGuide
    ? '<p>Check the Australian Department of Home Affairs <a href="https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/changes-to-student-visa-application-rules-500-590/family-members">current Student visa family-member rules and exemptions</a> before applying.</p>'
    : '';
  const updatedMarkup =
    updatedFmt && updatedFmt !== publishedFmt
      ? `<span><i class="bi bi-clock-history"></i> Last updated: <time datetime="${updated}">${escapeHtml(updatedFmt)}</time></span>`
      : `<span><i class="bi bi-clock"></i> ${escapeHtml(readTime)}</span>`;

  const articleHtml = `
        <div class="blog-detail-shell">
          <div class="blog-detail-main">
            <article class="blog-detail-article">
              <div class="blog-detail-header">
                <div class="blog-detail-eyebrow">${escapeHtml(category)}</div>
                <h1 class="blog-detail-title">${escapeHtml(title)}</h1>
                <p class="blog-detail-intro">${escapeHtml(stripHtml(blog.excerpt || ''))}</p>
                <div class="blog-detail-meta">
                  <span><i class="bi bi-person"></i> By ${escapeHtml(author)}</span>
                  ${published ? `<span><i class="bi bi-calendar3"></i> <time datetime="${published}">${escapeHtml(publishedFmt)}</time></span>` : ''}
                  ${updatedMarkup}
                </div>
              </div>

              ${featuredImage}

              <div class="blog-detail-highlight">
                <h2>Quick Takeaway</h2>
                <p>${escapeHtml(stripHtml(blog.excerpt || ''))}</p>
              </div>

              <div class="blog-detail-content">${officialGuidance}${content}</div>

              <div class="blog-detail-footer">
                <div class="blog-detail-share">
                  <span>Share:</span>
                  <a class="blog-share-btn" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}" target="_blank" rel="noopener noreferrer" aria-label="Facebook" title="Facebook"><i class="bi bi-facebook"></i></a>
                  <a class="blog-share-btn" href="https://wa.me/?text=${encodeURIComponent(title)}%20${encodeURIComponent(url)}" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp" title="WhatsApp"><i class="bi bi-whatsapp"></i></a>
                  <a class="blog-share-btn" href="https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}" target="_blank" rel="noopener noreferrer" aria-label="LinkedIn" title="LinkedIn"><i class="bi bi-linkedin"></i></a>
                </div>
                <a href="../blogs.html" class="blog-back-link"><i class="bi bi-arrow-left"></i> Back to All Blogs</a>
              </div>
            </article>

            <div class="blog-detail-cta">
              <div>
                <h3>Need Help With Your SOP?</h3>
                <p>Get a personalized, professionally written Statement of Purpose tailored to your academic goals and study destination.</p>
              </div>
              <a class="cta-button" href="/#contact">Get Started Now <i class="bi bi-arrow-right"></i></a>
            </div>
          </div>

          <aside class="blog-toc-wrap">
            <div class="blog-toc">
              <h3>In This Article</h3>
              <ul>
                <li><a href="#top"><span class="blog-toc-number">01</span><span>Overview</span></a></li>
              </ul>
            </div>
          </aside>
        </div>
  `;

  // Replace the JS-loaded detail wrapper with the static article.
  html = html.replace(
    /<div class="blog-detail-wrapper" id="blog-content">[\s\S]*?<\/div>\s*<\/div>\s*<\/section>/,
    () => `<div class="blog-detail-wrapper">${articleHtml}</div>\n    </div>\n  </section>`
  );

  // Keep the article enhancement script, without loading Supabase for static content.
  html = html.replace(
    /  <!-- Supabase JS -->[\s\S]*?<script src="assets\/js\/public-blogs\.js\?v=4"><\/script>/,
    '  <script src="assets/js/public-blogs.js?v=4"></script>'
  );
  html = html.replace('NEPSOP_PUBLIC.blogs.loadBlogDetail();', 'NEPSOP_PUBLIC.blogs.initStaticBlogDetail();');
  html = html.replace("typeof NEPSOP_PUBLIC.blogs.loadBlogDetail", "typeof NEPSOP_PUBLIC.blogs.initStaticBlogDetail");

  // Fix relative asset paths (generated pages live one level deeper, in /blogs/).
  html = html.replace(/(href|src)="assets\//g, '$1="../assets/');
  html = html.replace(
    /href="(?!https?:|\/|#|mailto:|tel:|wa\.me|\.\.\/|assets\/)([^"]*\.html[^"]*)"/g,
    'href="../$1"'
  );

  return html;
}

// ---------------------------------------------------------------------------
// Sitemap generation
// ---------------------------------------------------------------------------

function generateSitemap(blogs) {
  const lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'];

  for (const file of STATIC_PAGES) {
    const loc = file === 'index.html' ? `${SITE_URL}/` : `${SITE_URL}/${file}`;
    lines.push(`  <url><loc>${loc}</loc></url>`);
  }

  for (const blog of blogs) {
    const loc = `${SITE_URL}/blogs/${encodeURIComponent(blog.slug)}.html`;
    lines.push('  <url>');
    lines.push(`    <loc>${loc}</loc>`);
    if (blog.lastmod) lines.push(`    <lastmod>${blog.lastmod.slice(0, 10)}</lastmod>`);
    lines.push('  </url>');
  }

  lines.push('</urlset>');
  return lines.join('\n') + '\n';
}

// ---------------------------------------------------------------------------
// llms.txt generation
// ---------------------------------------------------------------------------

function generateLlmsTxt(blogs) {
  const lines = [];
  lines.push('# nep.SOP');
  lines.push('');
  lines.push('> nep.SOP provides online Statement of Purpose (SOP) writing and revision services for applicants in Nepal.');
  lines.push('');
  lines.push('## About');
  lines.push('');
  lines.push('The site explains its writing process and offers guides on university admissions, student visas, and dependent visas. Check current visa requirements with the relevant immigration authority.');
  lines.push('');
  lines.push('## Key Pages');
  lines.push('');
  lines.push(`- [Home](${SITE_URL}/)`);
  lines.push('- [SOP Writing Services in Nepal](' + SITE_URL + '/sop-writing-nepal.html)');
  lines.push('- [Australia SOP](' + SITE_URL + '/australia-sop.html)');
  lines.push('- [Canada SOP](' + SITE_URL + '/canada-sop.html)');
  lines.push('- [USA SOP](' + SITE_URL + '/usa-sop.html)');
  lines.push('- [UK SOP](' + SITE_URL + '/uk-sop.html)');
  lines.push('- [Germany SOP](' + SITE_URL + '/germany-sop.html)');
  lines.push('- [Malta SOP](' + SITE_URL + '/malta-sop.html)');
  lines.push('- [Dependent Visa SOP](' + SITE_URL + '/dependent-visa-sop.html)');
  lines.push('- [Relationship History & Timeline](' + SITE_URL + '/relationship-history-timeline.html)');
  lines.push('- [Why Choose nep.SOP](' + SITE_URL + '/why-choose-nepsop.html)');
  lines.push('- [Experienced SOP Writers](' + SITE_URL + '/experienced-sop-writers.html)');
  lines.push('- [Multi-Country Expertise](' + SITE_URL + '/multi-country-sop-expertise.html)');
  lines.push('- [Plagiarism-Free SOP Writing](' + SITE_URL + '/plagiarism-free-sop-writing.html)');
  lines.push('- [100% Personalized SOPs](' + SITE_URL + '/100-personalized-sop-writing.html)');
  lines.push('- [SOP Revisions](' + SITE_URL + '/sop-revisions.html)');
  lines.push('- [SOP Customer Support](' + SITE_URL + '/sop-customer-support.html)');
  lines.push('- [Contact](' + SITE_URL + '/contact.html)');
  lines.push('');
  lines.push('## Blog');
  lines.push('');
  lines.push('- [All Articles](' + SITE_URL + '/blogs.html)');
  for (const blog of blogs) {
    lines.push(`- [${blog.title.replace(/[\[\]\r\n]/g, ' ')}](${SITE_URL}/blogs/${encodeURIComponent(blog.slug)}.html)`);
  }
  lines.push('');
  lines.push('## Contact');
  lines.push('');
  lines.push('- Email: info@nepsop.com.np');
  lines.push('- Phone / WhatsApp: +977-9861935709');
  lines.push('- Website: https://nepsop.com.np');
  lines.push('');
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function updateBlogIndex(articles) {
  const file = path.join(ROOT, 'blogs.html');
  const template = fs.readFileSync(file, 'utf8');
  const cards = articles.map(({ slug, title, description }) => `
        <div class="col-lg-4 col-md-6" data-static-blog-card>
          <article class="blog-card">
            <div class="blog-card-body">
              <h2 class="blog-card-title"><a href="blogs/${encodeURIComponent(slug)}.html">${escapeHtml(title)}</a></h2>
              <p>${escapeHtml(description)}</p>
            </div>
          </article>
        </div>`).join('');
  fs.writeFileSync(file, template.replace(
    /<!-- Static articles start -->[\s\S]*?<!-- Static articles end -->/,
    () => `<!-- Static articles start -->${cards}
        <!-- Static articles end -->`
  ));
}

async function main() {
  const blogsDir = path.join(ROOT, 'blogs');
  const manifestPath = path.join(blogsDir, 'manifest.json');
  let articles;

  if (!supabaseUrl || !supabaseKey) {
    articles = JSON.parse(fs.readFileSync(manifestPath, 'utf8')).articles;
    log(`Using ${articles.length} checked-in static blog(s).`);
  } else {
    const { createClient } = require('@supabase/supabase-js');
    const supabase = createClient(supabaseUrl, supabaseKey);
    const { data, error } = await supabase
      .from('blogs')
      .select('*')
      .eq('status', 'published')
      .order('published_at', { ascending: false });

    if (error) throw error;
    const blogs = (data || []).filter(isIndexableBlog);
    const mediaDir = path.join(blogsDir, 'media');
    fs.mkdirSync(mediaDir, { recursive: true });

    const slugs = new Set();
    const images = new Set();
    articles = [];
    for (const blog of blogs) {
      const slug = blog.slug || slugify(blog.title) || String(blog.id);
      if (/[\\/\u0000-\u001f]/.test(slug) || slugs.has(slug)) {
        throw new Error('Published articles must have unique, single-segment slugs.');
      }
      slugs.add(slug);
      const featured = await prepareFeaturedImage(blog, slug, mediaDir);
      if (featured.filename) images.add(featured.filename);
      fs.writeFileSync(path.join(blogsDir, `${slug}.html`), generateBlogPage(blog, slug, featured));
      articles.push({
        slug,
        title: blog.title,
        description: stripHtml(blog.excerpt).slice(0, 155),
        lastmod: isoDate(blog.updated_at || blog.published_at || blog.created_at),
      });
    }

    for (const file of fs.readdirSync(blogsDir)) {
      if (file.endsWith('.html') && !slugs.has(file.slice(0, -5))) fs.unlinkSync(path.join(blogsDir, file));
    }
    for (const file of fs.readdirSync(mediaDir)) {
      if (file.endsWith('.webp') && !images.has(file)) fs.unlinkSync(path.join(mediaDir, file));
    }
    fs.writeFileSync(manifestPath, JSON.stringify({ articles, slugs: [...slugs] }, null, 2) + '\n');
    log(`Generated ${articles.length} static blog(s) from ${(data || []).length} published records.`);
  }

  updateBlogIndex(articles);
  fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), generateSitemap(articles));
  fs.writeFileSync(path.join(ROOT, 'llms.txt'), generateLlmsTxt(articles));
}

module.exports = main;
if (require.main === module) {
  main().catch((err) => {
    console.error('[blog-gen] Static blog generation failed:', err.message);
    process.exitCode = 1;
  });
}
