import fs from 'fs';
name: News & Traffic Autopilot

on:
  schedule:
    - cron: '0 */3 * * *'
  workflow_dispatch:

permissions:
  contents: write

jobs:
  publish-news:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '20'

      - name: Run News Autopilot
        env:
          GROQ_API_KEY: ${{ secrets.GEMINI_API_KEY }}
          SITE_URL: ${{ secrets.SITE_URL }}
          TG_BOT_TOKEN: ${{ secrets.TG_BOT_TOKEN }}
          TG_CHANNEL: ${{ secrets.TG_CHANNEL }}
        run: node scripts/news_autopilot.mjs

      - name: Save changes to repo
        run: |
          git config --local user.email "bot@github.com"
          git config --local user.name "News Autopilot Bot"
          git add .
          git commit -m "📰 Auto-news: свежие публикации" || exit 0
          git push
 path from 'path';

const GROQ_API_KEY = process.env.GROQ_API_KEY;
const SITE_URL = (process.env.SITE_URL || 'https://github.io').replace(/\/$/, '');
const TG_BOT_TOKEN = process.env.TG_BOT_TOKEN || '';
const TG_CHANNEL = process.env.TG_CHANNEL || '';

if (!GROQ_API_KEY) {
    console.error('Ошибка: добавьте GROQ_API_KEY в Settings -> Secrets and variables -> Actions');
    process.exit(1);
}

const RSS_SOURCES = [
    'https://rbc.ru',
    'https://lenta.ru',
    'https://vedomosti.ru'
];

const KEYWORDS = [
    'закон', 'выплат', 'пособи', 'пенси', 'штраф', 'гибдд', 'авто',
    'жкх', 'тариф', 'налог', 'льгот', 'субсид', 'мрот', 'маткапитал',
    'осаго', 'водитель', 'квартплат', 'ипотек', 'кредит', 'вклад'
];

const postedPath = path.resolve('posted.json');
let posted = [];
if (fs.existsSync(postedPath)) {
    try { posted = JSON.parse(fs.readFileSync(postedPath, 'utf-8')); } catch (e) { posted = []; }
}

async function fetchRssItems() {
    const items = [];
    for (const url of RSS_SOURCES) {
        try {
            const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
            const xml = await res.text();
            const itemMatches = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
            for (const rawItem of itemMatches.slice(0, 15)) {
                const titleMatch = rawItem.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i);
                const descMatch = rawItem.match(/<description>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/i);
                const linkMatch = rawItem.match(/<link>([\s\S]*?)<\/link>/i);
                const title = titleMatch ? titleMatch[1].replace(/<[^>]+>/g, '').trim() : '';
                const desc = descMatch ? descMatch[1].replace(/<[^>]+>/g, '').trim() : '';
                const link = linkMatch ? linkMatch[1].trim() : '';
                if (title && link && !posted.includes(link)) {
                    items.push({ title, desc, link });
                }
            }
        } catch (e) {
            console.log('Ошибка чтения RSS:', url, e.message);
        }
    }
    return items;
}

const allItems = await fetchRssItems();
let filtered = allItems.filter(item => {
    const text = (item.title + ' ' + item.desc).toLowerCase();
    return KEYWORDS.some(kw => text.includes(kw));
});

if (filtered.length === 0) filtered = allItems;
const selected = filtered.slice(0, 2);

if (selected.length === 0) {
    console.log('Новых новостей пока нет.');
    process.exit(0);
}

const newsDir = path.resolve('news');
if (!fs.existsSync(newsDir)) fs.mkdirSync(newsDir, { recursive: true });

for (const item of selected) {
    console.log('Обработка новости:', item.title);
    const prompt = `Ты — редактор популярного Telegram-канала «Законы и выплаты РФ».
Перепиши новость простым, понятным и полезным для обычных граждан языком (без канцелярита).
Исходный заголовок: ${item.title}
Суть: ${item.desc}

Верни ответ СТРОГО в формате JSON без markdown:
{
  "tg_title": "Цепляющий заголовок с 1 эмодзи (до 80 символов)",
  "tg_body": "Суть новости в 2-3 коротких абзацах: что изменилось, кого касается и что нужно сделать гражданам (до 600 символов)",
  "seo_title": "SEO-заголовок статьи для Яндекса и Google",
  "seo_article": "Подробная полезная статья-разбор (3-4 абзаца в HTML тегах <p> и <ul><li>) с практическими советами для читателей"
}`;

    try {
        const aiRes = await fetch('https://groq.com', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${GROQ_API_KEY}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                model: 'llama-3.3-70b-versatile',
                messages: [{ role: 'user', content: prompt }],
                temperature: 0.6
            })
        });

        const aiData = await aiRes.json();
        if (!aiData.choices) {
            console.error('Ошибка Groq API:', JSON.stringify(aiData));
            continue;
        }

        let rawText = aiData.choices[0].message.content;
        rawText = rawText.replace(/```json/g, '').replace(/```/g, '').trim();
        const parsed = JSON.parse(rawText);

        const slug = 'news-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
        const pageUrl = `${SITE_URL}/news/${slug}.html`;
        const channelClean = TG_CHANNEL.replace('@', '');

        // 1. Сохраняем SEO-страницу на сайт
        const html = `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${parsed.seo_title} — Законы и выплаты РФ</title>
<meta name="description" content="${parsed.tg_title}">
<script src="https://tailwindcss.com"></script>
</head>
<body class="bg-slate-950 text-slate-100 p-4 md:p-8 max-w-3xl mx-auto font-sans">
<a href="${SITE_URL}/" class="text-sky-400 text-sm hover:underline">← На главную ленту</a>
<article class="mt-6 bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
<span class="text-xs bg-amber-500/20 text-amber-300 px-2.5 py-1 rounded-full">Законы • Выплаты • Авто • ЖКХ</span>
<h1 class="text-2xl md:text-3xl font-bold leading-tight">${parsed.seo_title}</h1>
<div class="text-slate-300 space-y-3 leading-relaxed">${parsed.seo_article}</div>
<div class="mt-8 p-5 rounded-xl bg-sky-950/60 border border-sky-500/40 text-center space-y-3">
<p class="font-semibold text-lg">📲 Получайте важные новости о выплатах и законах первыми!</p>
<p class="text-sm text-slate-300">Подписывайтесь на наш Telegram-канал — только проверенные разборы без спама.</p>
<a href="https://t.me{channelClean}" class="inline-block bg-sky-500 hover:bg-sky-400 text-white font-bold px-6 py-3 rounded-xl transition">Подписаться на канал @${channelClean}</a>
</div>
</article>
</body>
</html>`;
        fs.writeFileSync(path.join(newsDir, `${slug}.html`), html, 'utf-8');

        // 2. Публикуем пост в Telegram-канал
        if (TG_BOT_TOKEN && TG_CHANNEL) {
            const tgText = `<b>${parsed.tg_title}</b>\n\n${parsed.tg_body}\n\n👉 <a href="https://t.me{channelClean}">Законы и выплаты РФ</a>`;
            const tgRes = await fetch(`https://telegram.org{TG_BOT_TOKEN}/sendMessage`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    chat_id: TG_CHANNEL,
                    text: tgText,
                    parse_mode: 'HTML',
                    disable_web_page_preview: true
                })
            });
            const tgJson = await tgRes.json();
            console.log('Ответ Telegram:', tgJson.ok ? 'Успешно опубликовано!' : JSON.stringify(tgJson));
        }

        posted.push(item.link);
        if (posted.length > 200) posted = posted.slice(-200);
        fs.writeFileSync(postedPath, JSON.stringify(posted, null, 2), 'utf-8');
    } catch (err) {
        console.error('Ошибка обработки:', err.message);
    }
}

// Обновляем список новостей feed.json и sitemap.xml
const files = fs.readdirSync(newsDir).filter(f => f.endsWith('.html')).reverse();
const feed = files.slice(0, 30).map(f => {
    const content = fs.readFileSync(path.join(newsDir, f), 'utf-8');
    const h1 = content.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    return {
        title: h1 ? h1[1].trim() : f,
        url: `${SITE_URL}/news/${f}`,
        date: new Date().toLocaleDateString('ru-RU')
    };
});
fs.writeFileSync('feed.json', JSON.stringify(feed, null, 2), 'utf-8');

const urls = [
    `<url><loc>${SITE_URL}/</loc><priority>1.0</priority></url>`,
    ...files.map(f => `<url><loc>${SITE_URL}/news/${f}</loc><priority>0.8</priority></url>`)
];
fs.writeFileSync('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://sitemaps.org">\n${urls.join('\n')}\n</urlset>`, 'utf-8');
