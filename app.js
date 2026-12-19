const H = 'https://';
const GROQ_URL = [H, 'api', '.', 'groq', '.', 'com', '/openai/v1/chat/completions'].join('');
const MODELS_URL = [H, 'api', '.', 'groq', '.', 'com', '/openai/v1/models'].join('');

let apiKey = localStorage.getItem('groq_api_key') || localStorage.getItem('gemini_api_key') || '';

function updateApiBadge() {
    const btn = document.getElementById('apiStatusBtn');
    if (!btn) return;
    if (apiKey && apiKey.startsWith('gsk_')) {
        btn.innerHTML = '✅ Groq API подключён';
        btn.className = 'px-3 py-1.5 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-xs font-medium';
    } else {
        btn.innerHTML = '🔑 Ввести ключ Groq';
        btn.className = 'px-3 py-1.5 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/40 text-xs font-medium';
    }
}

window.openApiModal = function () {
    const modal = document.getElementById('apiModal');
    const input = document.getElementById('apiKeyInput');
    if (input) input.value = apiKey;
    if (modal) modal.classList.remove('hidden');
};

window.closeApiModal = function () {
    const modal = document.getElementById('apiModal');
    if (modal) modal.classList.add('hidden');
};

window.saveApiKey = function () {
    const input = document.getElementById('apiKeyInput');
    if (!input) return;
    apiKey = input.value.trim();
    localStorage.setItem('groq_api_key', apiKey);
    updateApiBadge();
    window.closeApiModal();
};

async function askGroq(prompt, temp = 0.5) {
    if (!apiKey) {
        window.openApiModal();
        throw new Error('Введите бесплатный ключ Groq API (начинается с gsk_...)');
    }
    let model = 'openai/gpt-oss-120b';
    try {
        const mRes = await fetch(MODELS_URL, { headers: { 'Authorization': `Bearer ${apiKey}` } });
        const mData = await mRes.json();
        const ids = (mData.data || []).map(m => m.id).filter(id => !id.includes('whisper') && !id.includes('guard') && !id.includes('tts'));
        const pref = ['openai/gpt-oss-120b', 'llama-3.1-8b-instant', 'openai/gpt-oss-20b', 'qwen/qwen3-32b'];
        for (const p of pref) { if (ids.includes(p)) { model = p; break; } }
    } catch (e) {}

    const res = await fetch(GROQ_URL, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            model,
            messages: [{ role: 'user', content: prompt }],
            temperature: temp
        })
    });
    const data = await res.json();
    if (!data.choices) {
        throw new Error(data.error?.message || 'Ошибка ответа Groq API. Проверьте ключ gsk_...');
    }
    return data.choices[0].message.content;
}

window.switchTab = function (tabId) {
    document.querySelectorAll('.tab-section').forEach(el => el.classList.add('hidden'));
    const target = document.getElementById(tabId);
    if (target) target.classList.remove('hidden');
};

window.askMentor = async function (presetText) {
    const input = document.getElementById('mentorInput');
    const chatBox = document.getElementById('mentorChat');
    const question = presetText || (input ? input.value.trim() : '');
    if (!question) return;
    if (input && !presetText) input.value = '';

    if (chatBox) {
        chatBox.innerHTML += `<div class="bg-sky-900/40 border border-sky-500/30 rounded-xl p-3 text-sm text-sky-100 ml-6"><b>Вы:</b> ${question}</div>`;
        const loadId = 'load-' + Date.now();
        chatBox.innerHTML += `<div id="${loadId}" class="bg-slate-800/80 rounded-xl p-3 text-sm text-slate-400 mr-6">⏳ ИИ-Наставник готовит ответ...</div>`;
        chatBox.scrollTop = chatBox.scrollHeight;

        try {
            const prompt = `Ты — опытный наставник по развитию и монетизации российского Telegram-канала «Законы и выплаты РФ» (@zakon_vyplaty_rf). Отвечай кратко, по делу и с практическими советами. Вопрос владельца канала: ${question}`;
            const answer = await askGroq(prompt, 0.5);
            const loader = document.getElementById(loadId);
            if (loader) loader.innerHTML = `<b>🤖 Наставник:</b><br>${answer.replace(/\n/g, '<br>')}`;
        } catch (err) {
            const loader = document.getElementById(loadId);
            if (loader) loader.innerHTML = `<span class="text-rose-400">Ошибка: ${err.message}</span>`;
        }
        chatBox.scrollTop = chatBox.scrollHeight;
    }
};

window.generateFactory = async function () {
    const topicEl = document.getElementById('factoryTopic');
    const btn = document.getElementById('generateBtn');
    const topic = topicEl ? topicEl.value.trim() : '';
    if (!topic) return alert('Вставьте новость или тему для разбора');

    const origText = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '⏳ Генерируем материалы...'; }

    try {
        const prompt = `Ты — контент-продюсер российского Telegram-канала «Законы и выплаты РФ» (@zakon_vyplaty_rf).
На основе этой новости/темы создай 3 материала для привлечения подписчиков:
Новость: ${topic}

Верни ответ СТРОГО в формате JSON без markdown:
{
  "shorts": "Сценарий 15-секундного ролика для VK Клипов / YouTube Shorts (3 коротких кадра с цепляющим началом и призывом перейти в Telegram @zakon_vyplaty_rf)",
  "poll": "Пост-опрос для Telegram-канала (короткий подводящий текст + вопрос + 3 варианта ответа)",
  "dzen": "Статья для Яндекс Дзена (цепляющий заголовок + 3 абзаца понятного разбора для россиян + призыв подписаться на @zakon_vyplaty_rf)"
}`;
        const raw = await askGroq(prompt, 0.5);
        const clean = raw.replace(/```json/g, '').replace(/```/g, '').trim();
        const jsonMatch = clean.match(/\{[\s\S]*\}/);
        const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : clean);

        const sEl = document.getElementById('outShorts');
        const pEl = document.getElementById('outPoll');
        const dEl = document.getElementById('outDzen');
        if (sEl) sEl.value = parsed.shorts || '';
        if (pEl) pEl.value = parsed.poll || '';
        if (dEl) dEl.value = parsed.dzen || '';
    } catch (err) {
        alert('Ошибка: ' + err.message);
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = origText; }
    }
};

window.copyField = function (id) {
    const el = document.getElementById(id);
    if (!el || !el.value) return;
    navigator.clipboard.writeText(el.value);
    alert('Скопировано в буфер обмена!');
};

window.loadFeed = async function () {
    const box = document.getElementById('feedContainer');
    if (!box) return;
    try {
        const res = await fetch('feed.json?t=' + Date.now());
        const items = await res.json();
        if (!items || items.length === 0) {
            box.innerHTML = '<p class="text-slate-400 text-sm">Лента пока пуста. Запустите автопостер в GitHub Actions.</p>';
            return;
        }
        box.innerHTML = items.map(item => `
            <a href="${item.url}" target="_blank" class="block p-3 rounded-xl bg-slate-800/70 hover:bg-slate-800 border border-slate-700/60 transition">
                <div class="text-xs text-sky-400 mb-1">${item.date || 'Свежая статья'}</div>
                <div class="text-sm font-medium text-slate-100">${item.title}</div>
            </a>
        `).join('');
    } catch (e) {
        box.innerHTML = '<p class="text-slate-400 text-sm">Статьи появятся после первого выпуска новостей.</p>';
    }
};

document.addEventListener('DOMContentLoaded', () => {
    updateApiBadge();
    window.loadFeed();
});
