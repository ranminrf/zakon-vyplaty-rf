import fs from 'fs';
import path from 'path';

const GROQ_API_KEY = process.env.GROQ_API_KEY || process.env.GEMINI_API_KEY;
const H = 'https://';
const DEFAULT_SITE = [H, 'ranminrf', '.', 'github', '.', 'io/zakon-vyplaty-rf'].join('');
const SITE_URL = (process.env.SITE_URL || DEFAULT_SITE).replace(/\/$/, '');
const TG_BOT_TOKEN = process.env.TG_BOT_TOKEN || '';
const TG_CHANNEL = process.env.TG_CHANNEL || '@zakon_vyplaty_rf';

// Ключи для ВКонтакте (добавляются в GitHub Secrets: VK_TOKEN и VK_GROUP_ID)
const VK_TOKEN = process.env.VK_TOKEN || '';
const VK_GROUP_ID = process.env.VK_GROUP_ID || '';

if (!GROQ_API_KEY) {
    console.error('Ошибка: добавьте ключ в секрет GROQ_API_KEY или GEMINI_API_KEY');
    process.exit(1);
}

const RSS_SOURCES = [
    [H, 'ria', '.', 'ru/export/rss2/archive/index.xml'].join(''),
    [H, 'rg', '.', 'ru/xml/index.xml'].join(''),
    [H, 'rssexport', '.', 'rbc', '.', 'ru/rbcnews/news/30/full.rss'].join(''),
    [H, 'lenta', '.', 'ru/rss/news/russia'].join('')
];

const MUST_KEYWORDS = [
    'пособи', 'пенси', 'выплат', 'льгот', 'субсид', 'маткапитал', 'мрот', 'индексац',
    'штраф', 'гибдд', 'водител', 'осаго', 'пдд', 'автомобилист', 'авто', 'дорог', 'транспорт',
    'жкх', 'тариф', 'квартплат', 'капремонт', 'отоплен', 'счетчик', 'квартир', 'жиль',
    'налог', 'ндфл', 'вычет', 'самозанят', 'ипотек', 'кредит', 'вклад', 'банк', 'цен',
    'закон', 'госдум', 'правительств', 'россиян', 'граждан', 'социальн', 'семейн', 'дет'
];

const STOP_WORDS = [
    'акци', 'дивиденд', 'выручк', 'прибыл', 'убыт', 'завод', 'производител',
    'холдинг', 'инвестор', 'бирж', 'футбол', 'хоккей', 'матч', 'чемпионат',
    'сериал', 'актер', 'певец', 'шоу-бизнес', 'гороскоп'
];

const postedPath = path.resolve('posted.json');
let posted = [];
if (fs.existsSync(postedPath)) {
    try { posted = JSON.parse(fs.readFileSync(postedPath, 'utf-8')); } catch (e) { posted = []; }
}

const NOW = Date.now();
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

async function fetchRssItems() {
    const items = [];
    for (const url of RSS_SOURCES) {
        try {
            const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
            const xml = await res.text();
            const itemMatches = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
            for (const rawItem of itemMatches.slice(0, 35)) {
                const titleMatch = rawItem.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i);
                const descMatch = rawItem.match(/<description>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/i);
                const linkMatch = rawItem.match(/<link>([\s\S]*?)<\/link>/i);
                const dateMatch = rawItem.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);

                const title = titleMatch ? titleMatch[1].replace(/<[^>]+>/g, '').trim() : '';
                const desc = descMatch ? descMatch[1].replace(/<[^>]+>/g, '').trim() : '';
                const link = linkMatch ? linkMatch[1].trim() : '';
                const pubDateStr = dateMatch ? dateMatch[1].trim() : '';

                if (pubDateStr) {
                    const pubTime = Date.parse(pubDateStr);
                    if (!isNaN(pubTime) && (NOW - pubTime > MAX_AGE_MS)) {
                        continue;
                    }
                }

                if (title && link && !posted.includes(link)) {
                    items.push({ title, desc, link, pubDateStr });
                }
            }
        } catch (e) {
            console.log('Ошибка RSS:', url, e.message);
        }
    }
    return items;
}

const allItems = await fetchRssItems();
console.log('Свежих новостей за последние 24 часа:', allItems.length);

const filtered = allItems.filter(item => {
    const titleLow = item.title.toLowerCase();
    const fullLow = (item.title + ' ' + item.desc).toLowerCase();
    if (STOP_WORDS.some(sw => titleLow.includes(sw))) return false;
    return MUST_KEYWORDS.some(kw => fullLow.includes(kw));
});

console.log('Прошло фильтр по законам, деньгам и правам:', filtered.length);

if (filtered.length === 0) {
    console.log('Подходящих свежих новостей пока нет.');
    process.exit(0);
}

const selected = filtered.slice(0, 4);
const newsDir = path.resolve('news');
if (!fs.existsSync(newsDir)) fs.mkdirSync(newsDir, { recursive: true });

const GROQ_URL = [H, 'api', '.', 'groq', '.', 'com', '/openai/v1/chat/completions'].join('');
const MODELS_URL = [H, 'api', '.', 'groq', '.', 'com', '/openai/v1/models'].join('');
const TW_URL = [H, 'cdn', '.', 'tailwindcss', '.', 'com'].join('');
const TG_API = [H, 'api', '.', 'telegram', '.', 'org/bot'].join('');
const VK_API = [H, 'api', '.', 'vk', '.', 'com/method/wall.post'].join('');
const TG_LINK = [H, 't', '.', 'me/'].join('');

async function getActiveModel() {
    try {
        const res = await fetch(MODELS_URL, { headers: { 'Authorization': `Bearer ${GROQ_API_KEY}` } });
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

function escapeXml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

const activeModel = await getActiveModel();
const todayStr = new Date().toLocaleDateString('ru-RU');
let publishedCount = 0;

for (const item of selected) {
    if (publishedCount >= 2) break;
    console.log('Проверяем новость:', item.title);
    const prompt = `Ты — редактор российского Telegram-канала «Законы и выплаты РФ». Сегодня ${todayStr}.
Исходная новость: ${item.title}. ${item.desc}

ПРАВИЛА:
1. Используй ТОЛЬКО факты из исходной новости. Строго запрещено выдумывать должности, даты или цифры, которых нет в исходном тексте!
2. Если новость касается законов, пособий, пенсий, выплат, ЖКХ, налогов, авто, финансов, тарифов, цен или повседневной жизни граждан РФ — верни "skip": false.
3. Если это чистый криминал, спорт, шоу-бизнес или зарубежная политика без связи с жителями РФ — верни СТРОГО: {"skip": true}

Верни ответ СТРОГО в формате JSON без markdown:
{
  "skip": false,
  "tg_title": "Цепляющий заголовок с 1 эмодзи (до 80 символов)",
  "tg_body": "Суть новости в 2-3 коротких абзацах простым языком: что произошло и чем это важно для граждан РФ (до 600 символов)",
  "seo_title": "SEO-заголовок статьи для Яндекса и Дзена",
  "seo_article": "Подробная статья-разбор (3-4 абзаца в тегах <p>) строго по фактам из новости"
}`;

    try {
        const aiRes = await fetch(GROQ_URL, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${GROQ_API_KEY}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ model: activeModel, messages: [{ role: 'user', content: prompt }], temperature: 0.3 })
        });

        const aiData = await aiRes.json();
        if (!aiData.choices) continue;

        let rawText = aiData.choices[0].message.content.replace(/```json/g, '').replace(/```/g, '').trim();
        const jsonMatch = rawText.match(/\{[\s\S]*\}/);
        const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : rawText);

        posted.push(item.link);
        if (posted.length > 250) posted = posted.slice(-250);
        fs.writeFileSync(postedPath, JSON.stringify(posted, null, 2), 'utf-8');

        if (parsed.skip) {
            console.log('Отсеяно ИИ-редактором:', item.title);
            continue;
        }

        const slug = 'news-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
        const channelClean = TG_CHANNEL.replace('@', '');
        const tgUrlWithUtm = `${TG_LINK}${channelClean}`;

        // 1. Сохраняем HTML-страницу для сайта и RSS Яндекс Дзена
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
<a href="${tgUrlWithUtm}?start=dzen_auto" class="inline-block bg-sky-500 text-white font-bold px-6 py-3 rounded-xl">Подписаться на @${channelClean}</a>
</div>
</article>
</body>
</html>`;
        fs.writeFileSync(path.join(newsDir, `${slug}.html`), html, 'utf-8');

        // 2. Публикация в Telegram
        if (TG_BOT_TOKEN && TG_CHANNEL) {
            const tgText = `<b>${parsed.tg_title}</b>\n\n${parsed.tg_body}\n\n👉 <a href="${tgUrlWithUtm}">Законы и выплаты РФ</a>`;
            const tgRes = await fetch(`${TG_API}${TG_BOT_TOKEN}/sendMessage`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_id: TG_CHANNEL, text: tgText, parse_mode: 'HTML', disable_web_page_preview: true })
            });
            const tgJson = await tgRes.json();
            console.log('Ответ Telegram:', tgJson.ok ? 'Успешно опубликовано!' : JSON.stringify(tgJson));
            if (tgJson.ok) publishedCount++;
        }

        // 3. Автопостинг в группу ВКонтакте (если добавлены VK_TOKEN и VK_GROUP_ID)
        if (VK_TOKEN && VK_GROUP_ID) {
            try {
                const ownerId = String(VK_GROUP_ID).startsWith('-') ? String(VK_GROUP_ID) : `-${VK_GROUP_ID}`;
                const vkMessage = `${parsed.tg_title}\n\n${parsed.tg_body}\n\n📌 Полные разборы, таблицы выплат и образцы заявлений в нашем Telegram-канале: ${tgUrlWithUtm}?start=vk_auto`;
                const params = new URLSearchParams({
                    owner_id: ownerId,
                    from_group: '1',
                    message: vkMessage,
                    access_token: VK_TOKEN,
                    v: '5.199'
                });
                const vkRes = await fetch(VK_API, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                    body: params.toString()
                });
                const vkJson = await vkRes.json();
                console.log('Ответ ВКонтакте:', vkJson.response ? `Опубликовано (ID поста: ${vkJson.response.post_id})` : JSON.stringify(vkJson));
            } catch (vkErr) {
                console.error('Ошибка отправки в ВК:', vkErr.message);
            }
        }
    } catch (err) {
        console.error('Ошибка обработки:', err.message);
    }
}

// 4. Обновляем feed.json и генерируем dzen_rss.xml для автопостинга в Яндекс Дзен
const files = fs.readdirSync(newsDir).filter(f => f.endsWith('.html')).reverse();
const recentFiles = files.slice(0, 30);

const feed = recentFiles.map(f => {
    const content = fs.readFileSync(path.join(newsDir, f), 'utf-8');
    const h1 = content.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const bodyMatch = content.match(/<div class="text-slate-300[^>]*>([\s\S]*?)<\/div>/i);
    const stat = fs.statSync(path.join(newsDir, f));
    return {
        title: h1 ? h1[1].trim() : f,
        articleHtml: bodyMatch ? bodyMatch[1].trim() : '',
        url: `${SITE_URL}/news/${f}`,
        date: todayStr,
        pubDate: stat.mtime.toUTCString()
    };
});

fs.writeFileSync('feed.json', JSON.stringify(feed.map(({ title, url, date }) => ({ title, url, date })), null, 2), 'utf-8');

// Генерация полноценной RSS-ленты для Яндекс Дзена (https://ranminrf.github.io/zakon-vyplaty-rf/dzen_rss.xml)
const rssItemsXml = feed.map(item => {
    const channelClean = TG_CHANNEL.replace('@', '');
    const fullContent = `${item.articleHtml}<p><strong>📲 Подробные памятки, таблицы выплат и образцы заявлений — в нашем Telegram-канале: <a href="${TG_LINK}${channelClean}?start=dzen_rss">@${channelClean}</a></strong></p>`;
    return `  <item>
    <title>${escapeXml(item.title)}</title>
    <link>${escapeXml(item.url)}</link>
    <guid isPermaLink="true">${escapeXml(item.url)}</guid>
    <pubDate>${escapeXml(item.pubDate)}</pubDate>
    <content:encoded><![CDATA[${fullContent}]]></content:encoded>
  </item>`;
}).join('\n');

const dzenRssXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
<channel>
  <title>Законы, выплаты, авто, ЖКХ РФ</title>
  <link>${escapeXml(SITE_URL)}</link>
  <description>Разборы новых законов, пособий, пенсий, штрафов ГИБДД и правил ЖКХ простым языком.</description>
  <language>ru</language>
${rssItemsXml}
</channel>
</rss>`;

fs.writeFileSync('dzen_rss.xml', dzenRssXml, 'utf-8');
console.log('RSS-лента для Яндекс Дзена обновлена: dzen_rss.xml');
