import fs from 'fs';
import path from 'path';

const GROQ_API_KEY = process.env.GROQ_API_KEY || process.env.GEMINI_API_KEY;
const H = 'https://';
const HTTP = 'http://';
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

// Расширенный пул профильных, правовых, экономических и федеральных RSS-источников
const RSS_SOURCES = [
    [HTTP, 'duma', '.', 'gov', '.', 'ru/news/feed/'].join(''),
    [HTTP, 'government', '.', 'ru/docs/rss/'].join(''),
    [H, 'www', '.', 'pnp', '.', 'ru/rss/index.xml'].join(''),
    [H, 'rg', '.', 'ru/xml/index.xml'].join(''),
    [H, 'ria', '.', 'ru/export/rss2/archive/index.xml'].join(''),
    [H, 'rssexport', '.', 'rbc', '.', 'ru/rbcnews/news/30/full.rss'].join(''),
    [H, 'lenta', '.', 'ru/rss/news/russia'].join(''),
    [H, 'tass', '.', 'ru/rss/v2.xml'].join(''),
    [H, 'iz', '.', 'ru/xml/rss/all.xml'].join(''),
    [H, 'www', '.', 'vedomosti', '.', 'ru/rss/news'].join(''),
    [H, 'www', '.', 'kommersant', '.', 'ru/RSS/main.xml'].join(''),
    [H, 'www', '.', 'kp', '.', 'ru/rss/allsections.xml'].join(''),
    [H, 'aif', '.', 'ru/rss/news.php'].join(''),
    [H, 'www', '.', 'mk', '.', 'ru/rss/index.xml'].join(''),
    [H, 'pravo', '.', 'ru/rss/'].join(''),
    [H, 'www', '.', 'garant', '.', 'ru/rss/news/'].join('')
];

// Расширенные тематические ключевые слова: законы, выплаты, пособия, ЖКХ, налоги, финансы граждан, штрафы
const MUST_KEYWORDS = [
    'пособи', 'пенси', 'выплат', 'льгот', 'субсид', 'маткапитал', 'мрот', 'индексац',
    'прожиточн', 'соцфонд', 'сфр', 'больничн', 'декретн', 'алимент', 'наследств', 'стаж', 'балл',
    'штраф', 'гибдд', 'осаго', 'пдд', 'коап', 'водительск', 'техосмотр', 'утильсбор', 'автомобилист',
    'жкх', 'тариф', 'квартплат', 'капремонт', 'отоплен', 'счетчик', 'квитанц', 'коммунал', 'жилплощад', 'собственник', 'жиль', 'квартир',
    'налог', 'ндфл', 'вычет', 'самозанят', 'ипотек', 'кредит', 'вклад', 'ключев', 'ставк', 'зарплат', 'оклад', 'трудов',
    'закон', 'законопроект', 'госдум', 'постановлен', 'кодекс', 'указ', 'минтруд', 'минфин', 'минстрой', 'роспотребнадзор', 'госуслуг'
];

// Точечный фильтр против ДТП, происшествий, криминала, спорта и шоу-бизнеса (без лишних общих слов)
const STOP_WORDS = [
    'дтп', 'врезал', 'столкнул', 'тепловоз', 'локомотив', 'переезд', 'авари',
    'погиб', 'сбил', 'наехал', 'опрокинул', 'кювет', 'чп',
    'пожар', 'загорел', 'взрыв', 'обрушен', 'убийств', 'задержан', 'арестован', 'подозреваем',
    'уголовн', 'колони', 'приговор', 'ограблен', 'краж', 'наркотик',
    'дивиденд', 'выручк', 'прибыл', 'убыт', 'холдинг', 'инвестор', 'бирж',
    'футбол', 'хоккей', 'матч', 'чемпионат', 'сериал', 'актер', 'певец', 'шоу-бизнес', 'гороскоп', 'синоптик'
];

const postedPath = path.resolve('posted.json');
let posted = [];
if (fs.existsSync(postedPath)) {
    try { posted = JSON.parse(fs.readFileSync(postedPath, 'utf-8')); } catch (e) { posted = []; }
}

const NOW = Date.now();
const MAX_AGE_MS = 36 * 60 * 60 * 1000; // Расширили окно до 36 часов для выходных дней

async function fetchRssItems() {
    const items = [];
    for (const url of RSS_SOURCES) {
        try {
            const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
            const xml = await res.text();
            const itemMatches = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
            for (const rawItem of itemMatches.slice(0, 40)) {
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
console.log('Свежих новостей за последние 36 часов:', allItems.length);

const filtered = allItems.filter(item => {
    const fullLow = (item.title + ' ' + item.desc).toLowerCase();
    if (STOP_WORDS.some(sw => fullLow.includes(sw))) return false;
    return MUST_KEYWORDS.some(kw => fullLow.includes(kw));
});

console.log('Прошло фильтр по законам, выплатам и ЖКХ:', filtered.length);

if (filtered.length === 0) {
    console.log('Подходящих свежих новостей пока нет.');
    process.exit(0);
}

const selected = filtered.slice(0, 8);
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

function stripHtml(html) {
    return String(html || '')
        .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .trim();
}

const activeModel = await getActiveModel();
const todayStr = new Date().toLocaleDateString('ru-RU');
let publishedCount = 0;

for (const item of selected) {
    if (publishedCount >= 2) break;
    console.log('Проверяем новость:', item.title);
    const prompt = `Ты — главный редактор юридического и социального канала «Законы и выплаты РФ». Сегодня ${todayStr}.
Исходная новость: ${item.title}. ${item.desc}

СТРОГИЕ ПРАВИЛА ОТБОРА:
1. Используй ТОЛЬКО факты из исходной новости. Запрещено выдумывать даты, суммы или статьи законов.
2. Пропускай в публикацию ("skip": false) новости о принятых или готовящихся законах РФ, пособиях, пенсиях, социальных выплатах, льготах, налогах, вкладах и кредитах граждан, зарплатах, правилах и тарифах ЖКХ, защите прав потребителей, работе Госуслуг, а также изменениях в ПДД и штрафах КоАП.
3. ОБЯЗАТЕЛЬНО ОТКЛОНЯЙ ("skip": true) любые новости про ДТП, столкновения автомобилей или поездов, аварии, пожары, ЧП, криминал, задержания, уголовные приговоры, погоду, спорт, шоу-бизнес и частную бытовую хронику без связи с правами, деньгами или законами граждан.

Если новость не подходит, верни СТРОГО: {"skip": true}

Если новость подходит, верни ответ СТРОГО в формате JSON без markdown:
{
  "skip": false,
  "tg_title": "Цепляющий заголовок с 1 эмодзи (до 80 символов)",
  "tg_body": "Суть новости в 2-3 коротких абзацах простым языком: что изменилось и чем это важно для граждан РФ (до 550 символов)",
  "tg_memo": "Реальная практическая памятка из 3-4 коротких пунктов (с эмодзи ✅) прямо по этой новости: кому положено, куда обращаться (Соцфонд, Госуслуги, МФЦ, ФНС, ГИБДД, УК) и что проверить/сделать гражданам (до 450 символов, строго без выдуманных цифр)",
  "seo_title": "SEO-заголовок статьи для Яндекса и Дзена (с ключевыми словами: кто получит, когда, размер)",
  "seo_article": "Подробная статья-разбор (3-4 абзаца в тегах <p>) строго по фактам из новости",
  "traffic_comment": "Готовый экспертный комментарий на 2-3 предложения по теме этой новости для вставки под чужими постами в Дзене и ВК с нативным упоминанием канала @zakon_vyplaty_rf"
}`;

    try {
        const aiRes = await fetch(GROQ_URL, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${GROQ_API_KEY}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ model: activeModel, messages: [{ role: 'user', content: prompt }], temperature: 0.25 })
        });

        const aiData = await aiRes.json();
        if (!aiData.choices) continue;

        let rawText = aiData.choices[0].message.content.replace(/```json/g, '').replace(/```/g, '').trim();
        const jsonMatch = rawText.match(/\{[\s\S]*\}/);
        const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : rawText);

        posted.push(item.link);
        if (posted.length > 350) posted = posted.slice(-350);
        fs.writeFileSync(postedPath, JSON.stringify(posted, null, 2), 'utf-8');

        if (parsed.skip) {
            console.log('Отсеяно ИИ-редактором (не по теме законов/выплат/ЖКХ):', item.title);
            continue;
        }

        const slug = 'news-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
        const channelClean = TG_CHANNEL.replace('@', '');
        const tgUrlDirect = `${TG_LINK}${channelClean}`;
        const tgDeepLink = `tg://resolve?domain=${channelClean}&start=dzen_auto`;
        const memoBlock = parsed.tg_memo || '✅ Следите за обновлениями на Госуслугах и в личном кабинете Соцфонда (СФР).';

        // 1. Сохраняем SEO-страницу статьи с авто-редиректом в TG по кнопке и реальной памяткой
        const html = `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeXml(parsed.seo_title)} — Законы и выплаты РФ</title>
<meta name="description" content="${escapeXml(parsed.tg_body.replace(/\n+/g, ' ').slice(0, 220))}">
<meta property="og:title" content="${escapeXml(parsed.tg_title)}">
<meta property="og:description" content="${escapeXml(parsed.tg_body.replace(/\n+/g, ' ').slice(0, 220))}">
<script src="${TW_URL}"></script>
</head>
<body class="bg-slate-950 text-slate-100 p-4 md:p-8 max-w-3xl mx-auto font-sans">
<a href="${SITE_URL}/" class="text-sky-400 text-sm">← На главную ленту</a>
<article class="mt-6 bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
<h1 class="text-2xl font-bold">${parsed.seo_title}</h1>
<div class="text-slate-300 space-y-3 leading-relaxed">${parsed.seo_article}</div>
<div class="p-4 rounded-xl bg-slate-800/80 border border-slate-700 space-y-2">
<p class="font-bold text-amber-300 text-sm">📌 Краткая памятка для граждан:</p>
<div class="text-sm text-slate-200 whitespace-pre-line">${escapeXml(memoBlock)}</div>
</div>
<div class="mt-6 p-5 rounded-xl bg-sky-950/60 border border-sky-500/40 text-center space-y-3">
<p class="font-semibold">📲 Ещё больше разборов законов, льгот и выплат — в нашем Telegram-канале!</p>
<a href="${tgDeepLink}" onclick="setTimeout(function(){ window.open('${tgUrlDirect}', '_blank'); }, 450);" class="inline-block w-full sm:w-auto bg-sky-500 hover:bg-sky-400 active:scale-95 transition text-white font-bold px-6 py-3.5 rounded-xl cursor-pointer">Подписаться на @${channelClean}</a>
<div class="pt-1 flex flex-col sm:flex-row items-center justify-center gap-2 text-xs text-slate-300">
<span>Если кнопка не открыла приложение:</span>
<button type="button" onclick="navigator.clipboard && navigator.clipboard.writeText('@${channelClean}'); this.textContent='Скопировано: @${channelClean}';" class="bg-slate-800 border border-slate-700 px-3 py-1.5 rounded-lg text-sky-400 font-semibold">Скопировать @${channelClean}</button>
</div>
</div>
</article>
</body>
</html>`;
        fs.writeFileSync(path.join(newsDir, `${slug}.html`), html, 'utf-8');

        // 2. Публикация в Telegram: сама новость + реальная практическая памятка прямо внутри поста
        if (TG_BOT_TOKEN && TG_CHANNEL) {
            const tgText = `<b>${parsed.tg_title}</b>\n\n${parsed.tg_body}\n\n<b>📌 Что важно знать и сделать:</b>\n${memoBlock}\n\n👉 Подписаться на канал: <b>@${channelClean}</b>\n🔗 Подробный разбор: ${SITE_URL}/news/${slug}.html`;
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
                const vkMessage = `${parsed.tg_title}\n\n${parsed.tg_body}\n\n📌 Что важно знать:\n${memoBlock}\n\n📲 Оперативные разборы законов и выплат в нашем Telegram: ${tgUrlDirect}?start=vk_auto`;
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

        // Сохраняем свежий комментарий для вкладки Авто-трафик
        if (parsed.traffic_comment) {
            const trafficPath = path.resolve('traffic_pack.json');
            let trafficPack = [];
            if (fs.existsSync(trafficPath)) {
                try { trafficPack = JSON.parse(fs.readFileSync(trafficPath, 'utf-8')); } catch (e) { trafficPack = []; }
            }
            trafficPack.unshift({
                date: todayStr,
                topic: parsed.tg_title,
                comment: parsed.traffic_comment,
                articleUrl: `${SITE_URL}/news/${slug}.html`
            });
            fs.writeFileSync(trafficPath, JSON.stringify(trafficPack.slice(0, 20), null, 2), 'utf-8');
        }
    } catch (err) {
        console.error('Ошибка обработки:', err.message);
    }
}

// 4. Обновляем feed.json, dzen_rss.xml и sitemap.xml
const files = fs.readdirSync(newsDir).filter(f => f.endsWith('.html')).reverse();
const recentFiles = files.slice(0, 30);

const feed = recentFiles.map(f => {
    const content = fs.readFileSync(path.join(newsDir, f), 'utf-8');
    const h1 = content.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const bodyMatch = content.match(/<div class="text-slate-300[^>]*>([\s\S]*?)<\/div>/i);
    const stat = fs.statSync(path.join(newsDir, f));
    const articleHtml = bodyMatch ? bodyMatch[1].trim() : '';
    const plainText = stripHtml(articleHtml);
    return {
        title: h1 ? h1[1].trim() : f,
        articleHtml,
        plainText,
        url: `${SITE_URL}/news/${f}`,
        date: todayStr,
        isoDate: stat.mtime.toISOString().split('T')[0],
        pubDate: stat.mtime.toUTCString()
    };
});

fs.writeFileSync('feed.json', JSON.stringify(feed.map(({ title, url, date }) => ({ title, url, date })), null, 2), 'utf-8');

const sitemapUrls = [
    `  <url><loc>${escapeXml(SITE_URL)}/</loc><changefreq>hourly</changefreq><priority>1.0</priority></url>`,
    ...files.slice(0, 100).map(f => `  <url><loc>${escapeXml(SITE_URL)}/news/${escapeXml(f)}</loc><changefreq>weekly</changefreq><priority>0.8</priority></url>`)
].join('\n');

const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapUrls}
</urlset>`;
fs.writeFileSync('sitemap.xml', sitemapXml, 'utf-8');

const robotsTxt = `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`;
fs.writeFileSync('robots.txt', robotsTxt, 'utf-8');

const rssItemsXml = feed.map(item => {
    const channelClean = TG_CHANNEL.replace('@', '');
    const vkCleanDesc = `${item.plainText.slice(0, 650)}\n\n📲 Оперативные разборы законов, пособий и правил ЖКХ — в нашем Telegram-канале: ${TG_LINK}${channelClean}?start=vk_rss`;
    const fullContent = `${item.articleHtml}<p><strong>📲 Оперативные разборы законов, пособий и правил ЖКХ — в нашем Telegram-канале: <a href="${TG_LINK}${channelClean}?start=dzen_rss">@${channelClean}</a></strong></p>`;
    return `  <item>
    <title>${escapeXml(item.title)}</title>
    <link>${escapeXml(item.url)}</link>
    <guid isPermaLink="true">${escapeXml(item.url)}</guid>
    <pubDate>${escapeXml(item.pubDate)}</pubDate>
    <description>${escapeXml(vkCleanDesc)}</description>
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
console.log('Обновлены: dzen_rss.xml, sitemap.xml, robots.txt и traffic_pack.json');
