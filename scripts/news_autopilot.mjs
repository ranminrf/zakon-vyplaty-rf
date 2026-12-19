import fs from 'fs';
import path from 'path';

const GROQ_API_KEY = process.env.GROQ_API_KEY || process.env.GEMINI_API_KEY;
const SITE_URL = (process.env.SITE_URL || 'https://github.io').replace(/\/$/, '');
const TG_BOT_TOKEN = process.env.TG_BOT_TOKEN || '';
const TG_CHANNEL = process.env.TG_CHANNEL || '@zakon_vyplaty_rf';

if (!GROQ_API_KEY) {
    console.error('Ошибка: добавьте ключ в секрет GROQ_API_KEY или GEMINI_API_KEY');
    process.exit(1);
}

const H = 'https://';
const RSS_SOURCES = [
    [H, 'rssexport', '.', 'rbc', '.', 'ru/rbcnews/news/30/full.rss'].join(''),
    [H, 'lenta', '.', 'ru/rss/news'].join(''),
    [H, 'www', '.', 'vedomosti', '.', 'ru/rss/news'].join('')
];

const KEYWORDS = [
    'выплат', 'пособи', 'пенси', 'штраф', 'гибдд', 'водител', 'осаго',
    'жкх', 'тариф', 'налог', 'льгот', 'субсид', 'мрот', 'маткапитал',
    'квартплат', 'ипотек', 'вклад', 'госдум', 'правительств', 'законопроект'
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
            for (const rawItem of itemMatches.slice(0, 20)) {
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
            console.log('Ошибка RSS:', url, e.message);
        }
    }
    return items;
}

const allItems = await fetchRssItems();
console.log('Найдено новостей в RSS:', allItems.length);

let filtered = allItems.filter(item => {
    const text = (item.title + ' ' + item.desc).toLowerCase();
    return KEYWORDS.some(kw => text.includes(kw));
});

if (filtered.length === 0) filtered = allItems;
const selected = filtered.slice(0, 2);

const newsDir = path.resolve('news');
if (!fs.existsSync(newsDir)) fs.mkdirSync(newsDir, { recursive: true });

const GROQ_URL = [H, 'api', '.', 'groq', '.', 'com', '/openai/v1/chat/completions'].join('');
const MODELS_URL = [H, 'api', '.', 'groq', '.', 'com', '/openai/v1/models'].join('');
const TW_URL = [H, 'cdn', '.', 'tailwindcss', '.', 'com'].join('');
const TG_API = [H, 'api', '.', 'telegram', '.', 'org/bot'].join('');
const TG_LINK = [H, 't', '.', 'me/'].join('');

async function getActiveModel() {
    try {
        const res = await fetch(MODELS_URL, {
            headers: { 'Authorization': `Bearer ${GROQ_API_KEY}` }
        });
        const data = await res.json();
        const ids = (data.data || []).map(m => m.id).filter(id => !id.includes('whisper') && !id.includes('guard') && !id.includes('tts'));
        const preferred = ['openai/gpt-oss-120b', 'llama-3.1-8b-instant', 'openai/gpt-oss-20b', 'qwen/qwen3-32b', 'gemma2-9b-it'];
        for (const p of preferred) {
            if (ids.includes(p)) return p;
        }
        if (ids.length > 0) return ids[0];
    } catch (e) {}
    return 'openai/gpt-oss-120b';
}

const activeModel = await getActiveModel();
console.log('Используем модель Groq:', activeModel);

for (const item of selected) {
    console.log('Обработка новости:', item.title);
    const prompt = `Ты — редактор российского Telegram-канала «Законы и выплаты РФ».
Перепиши новость простым, понятным и полезным для россиян языком.
Новость: ${item.title}. ${item.desc}

Верни ответ СТРОГО в формате JSON без markdown:
{
  "tg_title": "Цепляющий заголовок с 1 эмодзи (до 80 символов)",
  "tg_body": "Суть новости в 2-3 коротких абзацах: что изменилось, кого касается и что важно знать гражданам РФ (до 600 символов)",
  "seo_title": "SEO-заголовок статьи для Яндекса и Google",
  "seo_article": "Подробная статья-разбор (3-4 абзаца в тегах <p>) с практическими советами"
}`;

    try {
        const aiRes = await fetch(GROQ_URL, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${GROQ_API_KEY}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                model: activeModel,
                messages: [{ role: 'user', content: prompt }],
                temperature: 0.6
            })
        });

        const aiData = await aiRes.json();
        if (!aiData.choices) {
            console.error('Ошибка Groq:', JSON.stringify(aiData));
            continue;
        }

        let rawText = aiData.choices[0].message.content.replace(/```json/g, '').replace(/```/g, '').trim();
        const jsonMatch = rawText.match(/\{[\s\S]*\}/);
        const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : rawText);

        const slug = 'news-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
        const channelClean = TG_CHANNEL.replace('@', '');

        const html = `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${parsed.seo_title} — Законы и выплаты РФ</title>
<script src="${TW_URL}"></script>
</head>
<body class="bg-slate-950 text-slate-100 p-4 md:p-8 max-w-3xl mx-auto font-sans">
<a href="${SITE_URL}/" class="text-sky-400 text-sm">← На главную ленту</a>
<article class="mt-6 bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
<h1 class="text-2xl font-bold">${parsed.seo_title}</h1>
<div class="text-slate-300 space-y-3 leading-relaxed">${parsed.seo_article}</div>
<div class="mt-6 p-5 rounded-xl bg-sky-950/60 border border-sky-500/40 text-center space-y-3">
<p class="font-semibold">📲 Читайте важные новости о выплатах и законах первыми в Telegram!</p>
<a href="${TG_LINK}${channelClean}" class="inline-block bg-sky-500 text-white font-bold px-6 py-3 rounded-xl">Подписаться на @${channelClean}</a>
</div>
</article>
</body>
</html>`;
        fs.writeFileSync(path.join(newsDir, `${slug}.html`), html, 'utf-8');

        if (TG_BOT_TOKEN && TG_CHANNEL) {
            const tgText = `<b>${parsed.tg_title}</b>\n\n${parsed.tg_body}\n\n👉 <a href="${TG_LINK}${channelClean}">Законы и выплаты РФ</a>`;
            const tgRes = await fetch(`${TG_API}${TG_BOT_TOKEN}/sendMessage`, {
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

const files = fs.readdirSync(newsDir).filter(f => f.endsWith('.html')).reverse();
const feed = files.slice(0, 30).map(f => {
    const content = fs.readFileSync(path.join(newsDir, f), 'utf-8');
    const h1 = content.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    return { title: h1 ? h1[1].trim() : f, url: `${SITE_URL}/news/${f}`, date: new Date().toLocaleDateString('ru-RU') };
});
fs.writeFileSync('feed.json', JSON.stringify(feed, null, 2), 'utf-8');

const urls = [`<url><loc>${SITE_URL}/</loc><priority>1.0</priority></url>`, ...files.map(f => `<url><loc>${SITE_URL}/news/${f}</loc><priority>0.8</priority></url>`)];
fs.writeFileSync('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://sitemaps.org">\n${urls.join('\n')}\n</urlset>`, 'utf-8');
