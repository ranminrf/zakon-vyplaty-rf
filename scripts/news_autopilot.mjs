import fs from 'fs';
import path from 'path';

// Все секреты берутся ТОЛЬКО из GitHub Secrets
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const SITE_URL = (process.env.SITE_URL || '').replace(/\/$/, '');
const TG_BOT_TOKEN = process.env.TG_BOT_TOKEN || '';
const TG_CHANNEL = process.env.TG_CHANNEL || ''; // Например: @zakon_vyplaty_rf

if (!GEMINI_API_KEY) {
    console.error('Ошибка: добавьте GEMINI_API_KEY в Settings -> Secrets and variables -> Actions');
    process.exit(1);
}

const RSS_FEEDS = [
    'https://rssexport.rbc.ru/rbcnews/news/30/full.rss',
    'https://tass.ru/rss/v2.xml',
    'https://lenta.ru/rss/news'
];

const KEYWORDS = [
    'закон', 'выплат', 'пособи', 'пенси', 'штраф', 'гибдд', 'авто', 'водитель',
    'жкх', 'тариф', 'налог', 'льгот', 'материнск', 'субсид', 'зарплат', 'мрот', 'госдум'
];

const postedPath = path.resolve('posted.json');
const newsDir = path.resolve('news');
if (!fs.existsSync(newsDir)) fs.mkdirSync(newsDir, { recursive: true });

let posted = [];
if (fs.existsSync(postedPath)) {
    posted = JSON.parse(fs.readFileSync(postedPath, 'utf-8'));
}

async function fetchRssItems() {
    const items = [];
    for (const url of RSS_FEEDS) {
        try {
            const res = await fetch(url);
            const xml = await res.text();
            const matches = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)];
            for (const m of matches.slice(0, 20)) {
                const block = m[1];
                const title = (block.match(/<title><!\[CDATA\[([\s\S]*?)\]\]><\/title>/)?.[1] || block.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '').trim();
                const link = (block.match(/<link>([\s\S]*?)<\/link>/)?.[1] || '').trim();
                const desc = (block.match(/<description><!\[CDATA\[([\s\S]*?)\]\]><\/description>/)?.[1] || block.match(/<description>([\s\S]*?)<\/description>/)?.[1] || '').replace(/<[^>]+>/g, '').trim();

                if (title && link && !posted.includes(link)) {
                    const low = (title + ' ' + desc).toLowerCase();
                    if (KEYWORDS.some(k => low.includes(k))) {
                        items.push({ title, link, desc });
                    }
                }
            }
        } catch (e) {
            console.log('Ошибка чтения RSS:', url, e.message);
        }
    }
    return items;
}

const candidates = await fetchRssItems();
if (candidates.length === 0) {
    console.log('Подходящих свежих новостей по теме пока нет.');
    process.exit(0);
}

// Берём до 2 самых свежих новостей за один прогон
const selected = candidates.slice(0, 2);
const channelLink = TG_CHANNEL ? `https://t.me/${TG_CHANNEL.replace('@', '')}` : '../index.html';

for (const item of selected) {
    console.log('Обработка новости:', item.title);
    const prompt = `Ты — редактор популярного российского Telegram-канала про законы, выплаты, авто и ЖКХ.
Перепиши эту новость простым, понятным и полезным для обычных граждан языком без канцелярита.
Исходный заголовок: ${item.title}
Текст: ${item.desc}

Верни ответ СТРОГО в формате чистого JSON:
{
  "tg_post": "Пост для Telegram (до 900 символов): цепляющий заголовок с эмодзи, 2-3 коротких абзаца о том, что изменилось и кого касается, и короткий вопрос в конце для обсуждения.",
  "seo_title": "Заголовок статьи для поиска Яндекса и Google (до 65 символов)",
  "seo_article": "Подробная заметка для сайта (3-4 абзаца в HTML тегах <p>, <h3>) с разъяснением для граждан."
}`;

    try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
        });
        const data = await res.json();
        if (!data.candidates) continue;

        let raw = data.candidates[0].content.parts[0].text.replace(/```json/g, '').replace(/```/g, '').trim();
        const parsed = JSON.parse(raw);

        const slug = 'news-' + Date.now() + '-' + Math.floor(Math.random() * 100);
        const pageHtml = `<!DOCTYPE html>
<html lang="ru">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${parsed.seo_title}</title>
    <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-slate-950 text-slate-100 font-sans leading-relaxed">
    <main class="max-w-3xl mx-auto px-4 py-10 space-y-6">
        <a href="./index.html" class="text-xs text-blue-400 hover:underline">← Все свежие новости</a>
        <h1 class="text-2xl md:text-3xl font-extrabold text-white">${parsed.seo_title}</h1>
        <article class="space-y-4 text-slate-300 text-base">${parsed.seo_article}</article>

        <div class="p-6 rounded-2xl bg-slate-900 border border-blue-500/40 space-y-3">
            <h3 class="text-base font-bold text-white">✈️ Узнавайте о новых выплатах и законах первыми</h3>
            <p class="text-xs text-slate-400">Публикуем короткие разборы без лишней воды в нашем открытом Telegram-канале.</p>
            <a href="${channelLink}" target="_blank" class="inline-block bg-blue-600 hover:bg-blue-500 text-white font-bold px-5 py-2.5 rounded-xl text-sm transition">
                Подписаться на Telegram-канал
            </a>
        </div>
    </main>
</body>
</html>`;

        fs.writeFileSync(path.join(newsDir, `${slug}.html`), pageHtml, 'utf-8');
        posted.push(item.link);

        // Публикация в открытый Telegram-канал
        if (TG_BOT_TOKEN && TG_CHANNEL) {
            const footer = TG_CHANNEL ? `\n\n👉 Подписаться: ${TG_CHANNEL.startsWith('@') ? TG_CHANNEL : '@' + TG_CHANNEL}` : '';
            await fetch(`https://api.telegram.org/bot${TG_BOT_TOKEN}/sendMessage`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    chat_id: TG_CHANNEL.startsWith('@') ? TG_CHANNEL : '@' + TG_CHANNEL,
                    text: parsed.tg_post + footer
                })
            });
        }
    } catch (e) {
        console.error('Ошибка обработки новости:', e.message);
    }
}

// Храним последние 300 ссылок, чтобы не дублировать посты
fs.writeFileSync(postedPath, JSON.stringify(posted.slice(-300), null, 2), 'utf-8');

// Обновляем ленту новостей сайта news/index.html
const allNews = fs.readdirSync(newsDir).filter(f => f.endsWith('.html') && f !== 'index.html').reverse();
const listHtml = `<!DOCTYPE html>
<html lang="ru">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Свежие новости: Законы, Выплаты, Авто, ЖКХ</title>
    <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-slate-950 text-slate-100 p-6 max-w-4xl mx-auto space-y-6">
    <div class="flex flex-wrap justify-between items-center gap-3 border-b border-slate-800 pb-4">
        <h1 class="text-xl md:text-2xl font-bold text-blue-400">📰 Лента новостей: Законы, Выплаты, Авто и ЖКХ</h1>
        <div class="flex gap-2">
            <a href="../index.html" class="bg-slate-800 text-slate-200 px-3.5 py-2 rounded-xl text-xs font-semibold">⚙️ Панель управления</a>
            <a href="${channelLink}" target="_blank" class="bg-blue-600 text-white font-bold px-4 py-2 rounded-xl text-xs">✈️ Наш Telegram</a>
        </div>
    </div>
    <ul class="space-y-3">
        ${allNews.slice(0, 50).map(f => `<li><a href="./${f}" class="block p-4 rounded-xl bg-slate-900 border border-slate-800 hover:border-blue-500/50 transition text-sky-400 text-sm font-medium">Материал от ${new Date(Number(f.split('-')[1]) || Date.now()).toLocaleDateString('ru-RU')} — Открыть разбор →</a></li>`).join('\n')}
    </ul>
</body>
</html>`;
fs.writeFileSync(path.join(newsDir, 'index.html'), listHtml, 'utf-8');

if (SITE_URL) {
    const urls = [
        `<url><loc>${SITE_URL}/</loc><priority>1.0</priority></url>`,
        `<url><loc>${SITE_URL}/news/index.html</loc><priority>0.9</priority></url>`,
        ...allNews.slice(0, 50).map(f => `<url><loc>${SITE_URL}/news/${f}</loc><priority>0.8</priority></url>`)
    ];
    fs.writeFileSync('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`, 'utf-8');
}
