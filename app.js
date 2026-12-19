const H = 'https://';
const G_CHAT = [H, 'api', '.', 'groq', '.', 'com', '/openai/v1/chat/completions'].join('');
const G_MOD = [H, 'api', '.', 'groq', '.', 'com', '/openai/v1/models'].join('');
document.getElementById('tgBtn').href = [H, 't', '.', 'me/zakon_vyplaty_rf'].join('');

function findKey() {
    for (let i = 0; i < localStorage.length; i++) {
        const v = localStorage.getItem(localStorage.key(i)) || '';
        if (v.startsWith('gsk_')) return v.trim();
    }
    return '';
}
let apiKey = findKey();

function updBadge() {
    const b = document.getElementById('apiBadge');
    b.textContent = apiKey.startsWith('gsk_') ? '✅ Groq API подключён' : '🔑 Ввести ключ Groq';
}

function openTab(id) {
    document.querySelectorAll('.sec').forEach(e => e.classList.add('hidden'));
    document.querySelectorAll('.tab').forEach(e => e.classList.remove('active'));
    document.getElementById(id).classList.remove('hidden');
    const t = document.getElementById('t-' + id);
    if (t) t.classList.add('active');
    if (id === 'feedSec') loadFeed();
}

async function groq(prompt) {
    if (!apiKey.startsWith('gsk_')) {
        document.getElementById('modal').classList.remove('hidden');
        throw new Error('Введите ключ Groq (gsk_...)');
    }
    let model = 'openai/gpt-oss-120b';
    try {
        const r = await fetch(G_MOD, { headers: { 'Authorization': 'Bearer ' + apiKey } });
        const d = await r.json();
        const ids = (d.data || []).map(x => x.id).filter(x => !x.includes('whisper') && !x.includes('guard') && !x.includes('tts'));
        for (const p of ['openai/gpt-oss-120b', 'llama-3.1-8b-instant', 'openai/gpt-oss-20b']) {
            if (ids.includes(p)) { model = p; break; }
        }
    } catch (e) {}
    const res = await fetch(G_CHAT, {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }], temperature: 0.5 })
    });
    const data = await res.json();
    if (!data.choices) throw new Error(data.error?.message || 'Ошибка Groq API');
    return data.choices[0].message.content;
}

async function askAI(preset) {
    const inp = document.getElementById('qInput');
    const q = preset || inp.value.trim();
    if (!q) return;
    if (!preset) inp.value = '';
    const box = document.getElementById('chatBox');
    box.innerHTML += '<div class="msg-me">' + q + '</div>';
    const id = 'm' + Date.now();
    box.innerHTML += '<div id="' + id + '" class="msg-ai">⏳ Готовлю ответ...</div>';
    box.scrollTop = box.scrollHeight;
    try {
        const ans = await groq('Ты наставник российского Telegram-канала «Законы и выплаты РФ» (@zakon_vyplaty_rf). Отвечай кратко и практично: ' + q);
        document.getElementById(id).innerHTML = '<b style="color:#38bdf8;">ИИ-Наставник:</b><br>' + ans.replace(/\n/g, '<br>');
    } catch (e) {
        document.getElementById(id).innerHTML = '<span style="color:#fb7185;">⚠️ ' + e.message + '</span>';
    }
    box.scrollTop = box.scrollHeight;
}

async function makeContent() {
    const t = document.getElementById('topicIn').value.trim();
    if (!t) return alert('Вставьте текст новости');
    const b = document.getElementById('genBtn');
    b.disabled = true; b.textContent = '⏳ Генерируем...';
    try {
        const p = 'Ты контент-продюсер Telegram-канала «Законы и выплаты РФ» (@zakon_vyplaty_rf). Создай по новости 3 материала: ' + t + '. Верни СТРОГО JSON без markdown: {"shorts":"Сценарий 15-сек клипа с призывом подписаться на @zakon_vyplaty_rf","poll":"Пост-опрос с 3 вариантами","dzen":"Статья для Яндекс Дзена (заголовок + 3 абзаца + ссылка @zakon_vyplaty_rf)"}';
        const raw = await groq(p);
        const m = raw.match(/\{[\s\S]*\}/);
        const o = JSON.parse(m ? m[0] : raw);
        document.getElementById('out1').value = o.shorts || '';
        document.getElementById('out2').value = o.poll || '';
        document.getElementById('out3').value = o.dzen || '';
    } catch (e) {
        alert('Ошибка: ' + e.message);
    }
    b.disabled = false; b.textContent = '⚡ Сгенерировать Shorts, опрос и статью в Дзен';
}

async function loadFeed() {
    const el = document.getElementById('feedList');
    try {
        const r = await fetch('feed.json?t=' + Date.now());
        const arr = await r.json();
        el.innerHTML = arr.length ? arr.map(x => '<a class="feed-item" href="' + x.url + '" target="_blank"><div style="font-size:11px;color:#38bdf8;">' + x.date + '</div><div style="margin-top:3px;">' + x.title + '</div></a>').join('') : 'Статей пока нет.';
    } catch (e) {
        el.textContent = 'Статьи появятся после следующего выпуска новостей.';
    }
}

document.querySelectorAll('.tab').forEach(btn => btn.onclick = () => openTab(btn.dataset.tab));
document.getElementById('btnFeed').onclick = () => openTab('feedSec');
document.getElementById('btnReloadFeed').onclick = loadFeed;
document.getElementById('apiBadge').onclick = () => {
    document.getElementById('kField').value = apiKey;
    document.getElementById('modal').classList.remove('hidden');
};
document.getElementById('btnCancelModal').onclick = () => document.getElementById('modal').classList.add('hidden');
document.getElementById('btnSaveModal').onclick = () => {
    apiKey = document.getElementById('kField').value.trim();
    localStorage.setItem('groq_api_key', apiKey);
    updBadge();
    document.getElementById('modal').classList.add('hidden');
};
document.getElementById('btnClear').onclick = () => document.getElementById('chatBox').innerHTML = '';
document.getElementById('btnSend').onclick = () => askAI();
document.querySelectorAll('.preset-q').forEach(b => b.onclick = () => askAI(b.dataset.q));
document.getElementById('genBtn').onclick = makeContent;
document.querySelectorAll('.cp-btn').forEach(b => b.onclick = () => {
    const v = document.getElementById(b.dataset.target).value;
    if (v) { navigator.clipboard.writeText(v); alert('Скопировано!'); }
});
const calc = () => {
    const s = +document.getElementById('sRng').value, p = +document.getElementById('pRng').value;
    document.getElementById('sVal').textContent = s.toLocaleString('ru-RU');
    document.getElementById('pVal').textContent = p;
    document.getElementById('incOut').textContent = '~ ' + Math.round((s / 1000) * 300 * p).toLocaleString('ru-RU') + ' ₽ / мес';
};
document.getElementById('sRng').oninput = calc;
document.getElementById('pRng').oninput = calc;
updBadge();
