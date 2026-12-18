if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
}

let chatHistory = [];

function init() {
    const savedKey = localStorage.getItem('gemini_api_key') || '';
    const savedChannel = localStorage.getItem('tg_channel_url') || '';

    document.getElementById('apiKeyInput').value = savedKey;
    document.getElementById('savedChannelInput').value = savedChannel;
    if (savedChannel) {
        document.getElementById('channelLinkInput').value = savedChannel;
    }

    if (savedKey) {
        const btn = document.getElementById('settingsBtn');
        btn.innerHTML = '<span>✅ API подключён</span>';
        btn.classList.remove('text-amber-300', 'border-amber-500/40');
        btn.classList.add('text-emerald-400', 'border-emerald-500/40');
    }
    calcIncome();
}

function switchTab(tab) {
    ['mentor', 'factory', 'guide', 'money'].forEach(t => {
        document.getElementById('section-' + t).classList.add('hidden');
        const pill = document.getElementById('tab-' + t);
        pill.classList.remove('active');
        pill.classList.add('bg-slate-900/50');
    });
    document.getElementById('section-' + tab).classList.remove('hidden');
    const activePill = document.getElementById('tab-' + tab);
    activePill.classList.add('active');
    activePill.classList.remove('bg-slate-900/50');
}

function openSettings() {
    const m = document.getElementById('settingsModal');
    m.classList.remove('hidden');
    m.classList.add('flex');
}

function closeSettings() {
    const m = document.getElementById('settingsModal');
    m.classList.add('hidden');
    m.classList.remove('flex');
}

function saveSettings() {
    const key = document.getElementById('apiKeyInput').value.trim();
    const channel = document.getElementById('savedChannelInput').value.trim();
    localStorage.setItem('gemini_api_key', key);
    localStorage.setItem('tg_channel_url', channel);
    if (channel) {
        document.getElementById('channelLinkInput').value = channel;
    }
    closeSettings();
    init();
}

function copyField(id) {
    const val = document.getElementById(id).value;
    if (!val) return;
    navigator.clipboard.writeText(val);
    alert('Текст скопирован!');
}

async function callGemini(promptText) {
    const apiKey = localStorage.getItem('gemini_api_key');
    if (!apiKey) {
        openSettings();
        throw new Error('Сначала вставьте ваш бесплатный ключ Google Gemini API в настройках.');
    }

    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            contents: [{ parts: [{ text: promptText }] }]
        })
    });
    const data = await res.json();
    if (data.error) throw new Error(data.error.message);
    return data.candidates[0].content.parts[0].text;
}

// 1. ВСТРОЕННЫЙ ЧАТ-НАСТАВНИК
function appendChatBubble(sender, text, isUser = false) {
    const box = document.getElementById('chatMessages');
    const div = document.createElement('div');
    if (isUser) {
        div.className = 'bg-blue-600 text-white rounded-2xl rounded-tr-none p-3.5 max-w-[85%] ml-auto text-sm shadow';
        div.innerText = text;
    } else {
        div.className = 'bg-slate-800/90 border border-slate-700/70 rounded-2xl rounded-tl-none p-4 max-w-[90%] text-sm text-slate-200 space-y-1.5 whitespace-pre-wrap leading-relaxed';
        div.innerHTML = `<div class="font-bold text-blue-400 text-xs mb-1">${sender}</div><div>${escapeHtml(text)}</div>`;
    }
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
}

function escapeHtml(str) {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function askQuick(question) {
    document.getElementById('chatInput').value = question;
    sendChatMessage();
}

function clearChat() {
    chatHistory = [];
    document.getElementById('chatMessages').innerHTML = `
        <div class="bg-slate-800/80 border border-slate-700/70 rounded-2xl rounded-tl-none p-4 max-w-[88%] text-sm text-slate-200">
            <div class="font-bold text-blue-400 text-xs mb-1">ИИ-Наставник</div>
            <div>Чат очищен. Задайте любой новый вопрос по развитию канала и трафику!</div>
        </div>`;
}

async function sendChatMessage() {
    const input = document.getElementById('chatInput');
    const q = input.value.trim();
    if (!q) return;

    input.value = '';
    appendChatBubble('Вы', q, true);

    const btn = document.getElementById('chatSendBtn');
    btn.disabled = true;
    btn.innerText = 'Думаю...';

    try {
        const systemContext = `Ты — дружелюбный и практичный ИИ-наставник, встроенный в веб-приложение «Комбайн Трафика и Новостей» для владельца открытого Telegram-канала по теме «Законы, выплаты, авто и ЖКХ».
Отвечай простым, понятным человеческим языком без сложного жаргона, по шагам и с конкретными примерами.
Пользователь использует GitHub Pages, GitHub Actions (автопостер новостей каждые 3 часа из RSS) и перелив бесплатного трафика из YouTube Shorts, VK Клипов и Яндекс Дзена, чтобы набрать большую аудиторию и зарабатывать на рекламе.
История диалога: ${chatHistory.slice(-4).join('\n')}
Вопрос пользователя: ${q}`;

        const answer = await callGemini(systemContext);
        chatHistory.push(`Пользователь: ${q}`, `Наставник: ${answer}`);
        appendChatBubble('ИИ-Наставник', answer, false);
    } catch (e) {
        appendChatBubble('Система', '⚠️ ' + e.message, false);
    } finally {
        btn.disabled = false;
        btn.innerText = 'Отправить';
    }
}

// 2. ЗАВОД ПОДПИСЧИКОВ
async function generateTrafficPack() {
    const topic = document.getElementById('newsTopicInput').value.trim();
    const channel = document.getElementById('channelLinkInput').value.trim() || 'https://t.me/ваш_канал';
    if (!topic) return alert('Напишите новость или тему для разбора');

    const btn = document.getElementById('factoryBtn');
    btn.disabled = true;
    btn.innerText = '⏳ ИИ готовит сценарий, пост и статью...';

    try {
        const prompt = `Ты — опытный контент-мейкер и трафик-менеджер в нише «Законы, выплаты, авто и ЖКХ».
Тема: "${topic}".
Ссылка на открытый Telegram-канал: ${channel}.

Верни ответ СТРОГО в формате чистого JSON без markdown-разметки:
{
  "shorts": "Сценарий короткого вертикального видео на 25 секунд (цепляющий заголовок в первые 2 секунды, суть новости простыми словами, и призыв в конце: 'Подробный разбор и таблицы уже выложили в нашем Telegram по ссылке в профиле').",
  "telegram": "Готовый пост для Telegram-канала (цепляющий заголовок с эмодзи, 3-4 коротких абзаца с пользой, и вопрос в конце для комментариев/реакций).",
  "dzen": "Статья для Яндекс Дзена (заголовок, подзаголовки, понятное объяснение для людей и нативный призыв подписаться на оперативные новости в Telegram: ${channel})."
}`;
        let raw = await callGemini(prompt);
        raw = raw.replace(/```json/g, '').replace(/```/g, '').trim();
        const parsed = JSON.parse(raw);

        document.getElementById('outShorts').value = parsed.shorts;
        document.getElementById('outTg').value = parsed.telegram;
        document.getElementById('outDzen').value = parsed.dzen;
    } catch (e) {
        alert('Ошибка: ' + e.message);
    } finally {
        btn.disabled = false;
        btn.innerText = '⚡ Создать Shorts + Пост + Статью Дзен';
    }
}

// 3. КАЛЬКУЛЯТОР ДОХОДА
function calcIncome() {
    const subs = Number(document.getElementById('subsRange').value);
    const posts = Number(document.getElementById('postsRange').value);

    document.getElementById('subsVal').innerText = subs.toLocaleString('ru-RU') + ' чел.';
    document.getElementById('postsVal').innerText = posts + ' постов';

    // Средний охват поста в новостном канале ~35%, средний CPM в нише Законы/Авто/ЖКХ ~600 руб
    const viewsPerPost = subs * 0.35;
    const postPrice = Math.round((viewsPerPost / 1000) * 600);
    const totalMonth = postPrice * posts;

    document.getElementById('onePostPrice').innerText = '~ ' + postPrice.toLocaleString('ru-RU') + ' ₽';
    document.getElementById('monthIncome').innerText = '~ ' + totalMonth.toLocaleString('ru-RU') + ' ₽';
}

init();
