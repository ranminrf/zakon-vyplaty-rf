import fs from 'node:fs/promises';
import path from 'node:path';

const GROQ_API_KEY = (process.env.GROQ_API_KEY || '').trim();
const TG_BOT_TOKEN = (process.env.TG_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '').trim();
const TG_CHANNEL = (process.env.TG_CHANNEL || process.env.TELEGRAM_CHAT_ID || '@zakon_vyplaty_rf').trim();
const POSTED_FILE = path.resolve('data/posted.json');

if (!GROQ_API_KEY) {
  throw new Error('Не задан секрет GROQ_API_KEY в настройках репозитория GitHub.');
}
if (!TG_BOT_TOKEN) {
  throw new Error('Не задан секрет TG_BOT_TOKEN в настройках репозитория GitHub.');
}

const OFFICIAL_FEEDS = [
  {
    name: 'Российская газета — Общество (официальный публикатор законов РФ)',
    url: 'https://rg.ru/xml/rubrics/obshestvo.xml',
  },
  {
    name: 'Российская газета — Экономика (официальный публикатор законов РФ)',
    url: 'https://rg.ru/xml/rubrics/ekonomika.xml',
  },
  {
    name: 'Российская газета — Авто (официальный публикатор законов РФ)',
    url: 'https://rg.ru/xml/rubrics/auto.xml',
  },
  {
    name: 'Российская газета — Документы и законы',
    url: 'https://rg.ru/xml/index.xml',
  },
  {
    name: 'Парламентская газета (официальное издание Федерального Собрания РФ)',
    url: 'https://www.pnp.ru/rss/index.xml',
  },
];

const TOPIC_KEYWORDS = [
  'закон',
  'выплат',
  'пособи',
  'пенс',
  'жкх',
  'тариф',
  'авто',
  'штраф',
  'гибдд',
  'водит',
  'осаго',
  'налог',
  'льгот',
  'субсид',
  'мрот',
  'индексац',
  'материнск',
  'ипотек',
  'собственник',
  'квартир',
  'госуслуг',
  'соцфонд',
  'сфр',
  'россиян',
  'граждан',
];

function decodeEntities(str = '') {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&laquo;/g, '«')
    .replace(/&raquo;/g, '»')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

function stripTags(html = '') {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block, tagName) {
  const openTagRegex = new RegExp(`<${tagName}(?:\\s[^>]*)?>`, 'i');
  const openMatch = openTagRegex.exec(block);
  if (!openMatch) return '';
  const start = openMatch.index + openMatch[0].length;
  const closeTag = `</${tagName}>`;
  const end = block.toLowerCase().indexOf(closeTag.toLowerCase(), start);
  if (end === -1) return '';
  return decodeEntities(block.slice(start, end)).trim();
}

function extractItemLink(block) {
  const tagLink = stripTags(extractTag(block, 'link'));
  if (tagLink.startsWith('http')) return tagLink;

  const guidLink = stripTags(extractTag(block, 'guid'));
  if (guidLink.startsWith('http')) return guidLink;

  const urlMatch = block.match(/https?:\/\/[^\s<>"']+\.html/i);
  if (urlMatch) return decodeEntities(urlMatch[0]).trim();

  return '';
}

function extractEnclosureImage(block) {
  const encMatch = block.match(/<enclosure[^>]+url=["']([^"']+)["'][^>]*>/i);
  if (encMatch && /\.(jpe?g|png|webp)/i.test(encMatch[1])) {
    return encMatch[1];
  }
  const mediaMatch = block.match(/<media:content[^>]+url=["']([^"']+)["'][^>]*>/i);
  if (mediaMatch && /\.(jpe?g|png|webp)/i.test(mediaMatch[1])) {
    return mediaMatch[1];
  }
  return '';
}

async function fetchText(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} при запросе ${url}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function loadPosted() {
  try {
    const raw = await fs.readFile(POSTED_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function savePosted(list) {
  await fs.mkdir(path.dirname(POSTED_FILE), { recursive: true });
  await fs.writeFile(POSTED_FILE, JSON.stringify(list.slice(-300), null, 2), 'utf8');
}

function scoreItem(title, description) {
  const text = `${title} ${description}`.toLowerCase();
  let score = 0;
  for (const kw of TOPIC_KEYWORDS) {
    if (text.includes(kw)) score += 2;
  }
  return score;
}

async function collectCandidates(postedSet) {
  const candidates = [];
  const seenLinks = new Set();

  for (const feed of OFFICIAL_FEEDS) {
    try {
      const xml = await fetchText(feed.url);
      const rawBlocks = xml.split(/<item(?:\s[^>]*)?>/i).slice(1);
      console.log(`Лента «${feed.name}»: получено записей ${rawBlocks.length}`);

      for (const rawBlock of rawBlocks.slice(0, 40)) {
        const endIdx = rawBlock.toLowerCase().indexOf('</item>');
        const itemXml = endIdx !== -1 ? rawBlock.slice(0, endIdx) : rawBlock;

        const title = stripTags(extractTag(itemXml, 'title'));
        const link = extractItemLink(itemXml);
        const description = stripTags(extractTag(itemXml, 'description'));
        const pubDate = stripTags(extractTag(itemXml, 'pubDate'));
        const rssImage = extractEnclosureImage(itemXml);

        if (!title || !link || !link.startsWith('http')) continue;
        if (postedSet.has(link) || seenLinks.has(link)) continue;
        seenLinks.add(link);

        const score = scoreItem(title, description);
        candidates.push({
          sourceName: feed.name,
          title,
          link,
          description,
          pubDate,
          rssImage,
          score,
        });
      }
    } catch (err) {
      console.warn(`Пропуск ленты ${feed.url}: ${err.message}`);
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

function extractArticleDetails(html, baseUrl, fallbackImage) {
  let imageUrl = fallbackImage || '';

  const metaPatterns = [
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i,
    /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image["']/i,
  ];

  for (const rx of metaPatterns) {
    const m = html.match(rx);
    if (m && m[1]) {
      imageUrl = decodeEntities(m[1]).trim();
      break;
    }
  }

  if (imageUrl && imageUrl.startsWith('//')) {
    imageUrl = 'https:' + imageUrl;
  } else if (imageUrl && imageUrl.startsWith('/')) {
    try {
      imageUrl = new URL(imageUrl, baseUrl).href;
    } catch {
      imageUrl = '';
    }
  }

  const paragraphs = [];
  const pBlocks = html.split(/<p(?:\s[^>]*)?>/i).slice(1);
  for (const pBlock of pBlocks) {
    const endIdx = pBlock.toLowerCase().indexOf('</p>');
    const pInner = endIdx !== -1 ? pBlock.slice(0, endIdx) : pBlock;
    const clean = stripTags(pInner);
    if (clean.length >= 45 && !/cookie|подписывайт|редакц|все права защищены|©/i.test(clean)) {
      paragraphs.push(clean);
    }
  }

  const fullText = paragraphs.join('\n\n').slice(0, 7500);
  return { fullText, imageUrl };
}

async function resolveAvailableGroqModels() {
  const preferredOrder = [
    'openai/gpt-oss-120b',
    'openai/gpt-oss-20b',
    'qwen/qwen3.8-27b',
    'minimaxai/minimax-m2.7',
    'meta-models/muse-spark-open',
    'llama-3.3-70b-versatile',
    'llama-3.1-8b-instant',
  ];

  const skipWords = ['whisper', 'guard', 'safeguard', 'tts', 'audio', 'orpheus', 'prompt-guard'];

  try {
    const res = await fetch('https://api.groq.com/openai/v1/models', {
      headers: {
        Authorization: `Bearer ${GROQ_API_KEY}`,
      },
    });
    if (!res.ok) {
      return preferredOrder;
    }
    const json = await res.json();
    const activeIds = (json.data || [])
      .map((m) => m.id)
      .filter((id) => id && !skipWords.some((w) => id.toLowerCase().includes(w)));

    console.log('Доступные модели Groq для вашего ключа:', activeIds.join(', '));

    const ordered = [];
    for (const pref of preferredOrder) {
      if (activeIds.includes(pref)) ordered.push(pref);
    }
    for (const id of activeIds) {
      if (!ordered.includes(id)) ordered.push(id);
    }
    return ordered.length > 0 ? ordered : preferredOrder;
  } catch {
    return preferredOrder;
  }
}

async function rewriteFullArticle(candidate, fullText) {
  const sourceBody = fullText.length > 250 ? fullText : candidate.description;
  const channelLabel = TG_CHANNEL.startsWith('@') ? TG_CHANNEL : '@zakon_vyplaty_rf';

  const systemPrompt = `Ты — главный редактор полезного правового и потребительского канала «Законы • Выплаты • Авто • ЖКХ» (${channelLabel}).
Твоя задача: взять официальную новость/документ и полностью переработать её в глубокую, понятную, развёрнутую статью для обычных граждан России (объёмом 2200–3000 символов).

Строгие правила оформления:
1. Пиши живым, ясным, человеческим языком без канцелярита, но с точными цифрами, датами, статьями законов и суммами из исходного текста. Не выдумывай факты, которых нет в источнике.
2. Не используй Markdown-разметку (**звёздочки**, ### решётки). Используй только чистый текст, абзацы и аккуратные эмодзи для навигации по блокам.
3. Обязательная структура ответа (раздели на две части строгим маркером ===SPLIT===):

ЧАСТЬ 1 (до маркера ===SPLIT===, строго до 850 символов — пойдёт подписью к фотографии):
• Яркий, цепляющий заголовок заглавными буквами или с эмодзи.
• Короткий, сильный лид-абзац (3–4 предложения): что именно изменилось, кого касается и сколько денег/какая выгода или штраф на кону.

===SPLIT===

ЧАСТЬ 2 (после маркера ===SPLIT===, 1600–2300 символов — продолжение полной статьи):
• 📌 Суть изменений простыми словами (подробный разбор всех деталей из статьи).
• 👥 Кого именно это касается и какие есть условия / ограничения.
• 📋 Что нужно сделать гражданам (пошаговый порядок действий, куда обращаться, какие сроки).
• 📎 Источник: ${candidate.sourceName}
• В самом конце: лаконичный призыв сохранить пост и подписаться на ${channelLabel}.`;

  const userPrompt = `Официальный источник: ${candidate.sourceName}
Заголовок оригинала: ${candidate.title}
Дата: ${candidate.pubDate || 'Актуально сегодня'}
Ссылка: ${candidate.link}

Полный текст официального материала:
${sourceBody}`;

  const modelsToTry = await resolveAvailableGroqModels();
  let rawOutput = '';
  let lastError = null;

  for (const modelId of modelsToTry) {
    try {
      console.log(`Пробуем генерацию статьи через модель Groq: ${modelId}`);
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${GROQ_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: modelId,
          temperature: 0.45,
          max_tokens: 2400,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });

      if (!response.ok) {
        const errText = await response.text();
        lastError = new Error(`Модель ${modelId} вернула ${response.status}: ${errText}`);
        console.warn(lastError.message);
        continue;
      }

      const data = await response.json();
      const content = data.choices?.[0]?.message?.content?.trim();
      if (content && content.length > 200) {
        rawOutput = content;
        console.log(`Успешная генерация на модели: ${modelId}`);
        break;
      }
    } catch (err) {
      lastError = err;
      console.warn(`Сбой на модели ${modelId}: ${err.message}`);
    }
  }

  if (!rawOutput) {
    throw lastError || new Error('Ни одна из моделей Groq API не смогла сгенерировать статью.');
  }

  const cleaned = rawOutput
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/\*\*/g, '')
    .replace(/^#+\s*/gm, '')
    .trim();

  if (cleaned.includes('===SPLIT===')) {
    const [part1, ...rest] = cleaned.split('===SPLIT===');
    return {
      leadCaption: part1.trim().slice(0, 980),
      articleBody: rest.join('\n').trim().slice(0, 3950),
    };
  }

  return {
    leadCaption: cleaned.slice(0, 950),
    articleBody: cleaned.slice(950, 4800).trim(),
  };
}

async function downloadImageBuffer(imageUrl) {
  if (!imageUrl) return null;
  try {
    const res = await fetch(imageUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      },
    });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || 'image/jpeg';
    if (!contentType.startsWith('image/')) return null;
    const arrayBuffer = await res.arrayBuffer();
    if (arrayBuffer.byteLength < 5000) return null;
    return {
      buffer: Buffer.from(arrayBuffer),
      contentType,
    };
  } catch {
    return null;
  }
}

async function sendTelegramArticle({ imageUrl, leadCaption, articleBody }) {
  const tgBase = `https://api.telegram.org/bot${TG_BOT_TOKEN}`;
  let photoSent = false;

  const imgData = await downloadImageBuffer(imageUrl);
  if (imgData) {
    const form = new FormData();
    form.append('chat_id', TG_CHANNEL);
    form.append('caption', leadCaption);
    const ext = imgData.contentType.includes('png') ? 'png' : 'jpg';
    form.append('photo', new Blob([imgData.buffer], { type: imgData.contentType }), `cover.${ext}`);

    const photoRes = await fetch(`${tgBase}/sendPhoto`, {
      method: 'POST',
      body: form,
    });
    const photoJson = await photoRes.json();
    if (photoJson.ok) {
      photoSent = true;
    } else {
      console.warn('Не удалось отправить фото файлом:', JSON.stringify(photoJson));
    }
  }

  if (!photoSent && imageUrl) {
    const urlRes = await fetch(`${tgBase}/sendPhoto`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: TG_CHANNEL,
        photo: imageUrl,
        caption: leadCaption,
      }),
    });
    const urlJson = await urlRes.json();
    if (urlJson.ok) {
      photoSent = true;
    } else {
      console.warn('Не удалось отправить фото по URL:', JSON.stringify(urlJson));
    }
  }

  if (!photoSent) {
    const fallbackFull = `${leadCaption}\n\n${articleBody}`.trim().slice(0, 4050);
    const msgRes = await fetch(`${tgBase}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: TG_CHANNEL,
        text: fallbackFull,
        disable_web_page_preview: true,
      }),
    });
    const msgJson = await msgRes.json();
    if (!msgJson.ok) {
      throw new Error(`Ошибка Telegram sendMessage (chat_id=${TG_CHANNEL}): ${JSON.stringify(msgJson)}`);
    }
    return;
  }

  if (articleBody && articleBody.length > 30) {
    const bodyRes = await fetch(`${tgBase}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: TG_CHANNEL,
        text: articleBody,
        disable_notification: true,
        disable_web_page_preview: true,
      }),
    });
    const bodyJson = await bodyRes.json();
    if (!bodyJson.ok) {
      throw new Error(`Ошибка Telegram при отправке текста статьи: ${JSON.stringify(bodyJson)}`);
    }
  }
}

async function main() {
  console.log(`Целевой канал TG_CHANNEL: ${TG_CHANNEL}`);
  const posted = await loadPosted();
  const postedSet = new Set(posted);

  const candidates = await collectCandidates(postedSet);
  console.log(`Отобрано кандидатов для проверки: ${candidates.length}`);
  if (candidates.length === 0) {
    throw new Error('Не удалось получить ни одной новой статьи из официальных RSS-лент.');
  }

  let selected = null;
  let details = null;

  for (const candidate of candidates.slice(0, 10)) {
    try {
      const html = await fetchText(candidate.link);
      const parsed = extractArticleDetails(html, candidate.link, candidate.rssImage);
      if (parsed.fullText.length >= 250) {
        selected = candidate;
        details = parsed;
        if (parsed.imageUrl) break;
      }
    } catch (err) {
      console.warn(`Пропуск ${candidate.link}: ${err.message}`);
    }
  }

  if (!selected || !details) {
    selected = candidates[0];
    details = { fullText: selected.description, imageUrl: selected.rssImage };
  }

  console.log(`Выбрана официальная статья: ${selected.title} (${selected.link})`);
  console.log(`Найдено фото: ${details.imageUrl || 'нет'}`);

  const rewritten = await rewriteFullArticle(selected, details.fullText);
  await sendTelegramArticle({
    imageUrl: details.imageUrl,
    leadCaption: rewritten.leadCaption,
    articleBody: rewritten.articleBody,
  });

  posted.push(selected.link);
  await savePosted(posted);
  console.log('Статья успешно переработана и опубликована в канал!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
