var bgImg = null;
var DB_KEY = 'zv_boards_v9';
var variantIdx = 0;

function toast(m) {
  var el = document.getElementById('toast');
  if (!el) return;
  el.textContent = m;
  el.classList.add('show');
  setTimeout(function() { el.classList.remove('show'); }, 2400);
}

function buildPostVariants() {
  var tEl = document.getElementById('c-ttl');
  var sEl = document.getElementById('c-sub');
  var t = tEl ? tEl.value.trim() : 'Новые размеры выплат и компенсаций: кому положено и как оформить';
  var s = sEl ? sEl.value.trim() : 'Пошаговый порядок подачи документов через Госуслуги и МФЦ без отказа';
  var link = 'https://t.me/zakon_vyplaty_rf (@zakon_vyplaty_rf)';

  return [
    '📌 ' + t + '\n\n' + (s ? s + '\n\n' : '') + '👉 Подробный разбор, образцы заявлений и свежие законы по выплатам: ' + link,
    '⚖️ Важная информация по выплатам и льготам!\n\n' + t + (s ? '\n' + s : '') + '\n\nПолная инструкция и ответы на вопросы в канале: ' + link,
    '📢 Полезно знать каждому: ' + t + '\n\n' + (s ? 'Что важно учесть: ' + s + '\n\n' : '') + 'Все актуальные памятки и суммы собраны здесь: ' + link,
    '✅ Памятка по пособиям и компенсациям:\n' + t + '\n\n' + (s ? s + '\n\n' : '') + 'Сохраняйте и делитесь с близкими. Подробности в Telegram: ' + link,
    '💼 Разбор изменений законодательства: ' + t + '\n\n' + (s ? s + '\n\n' : '') + 'Пошаговый порядок оформления без лишних справок: ' + link,
    '🔔 Проверьте, положена ли вам выплата!\n\n' + t + (s ? '\n' + s : '') + '\n\nСписки документов и разборы ситуаций в канале: ' + link
  ];
}

function nextPostVariant(notify) {
  var list = buildPostVariants();
  variantIdx = (variantIdx + 1) % list.length;
  var ta = document.getElementById('post-txt');
  var lbl = document.getElementById('var-badge');
  if (ta) ta.value = list[variantIdx];
  if (lbl) lbl.textContent = 'Вариант ' + (variantIdx + 1) + ' из ' + list.length;
  if (notify) toast('Сгенерирован уникальный вариант №' + (variantIdx + 1));
}

function syncPost(notify) {
  var list = buildPostVariants();
  var ta = document.getElementById('post-txt');
  var lbl = document.getElementById('var-badge');
  if (ta) ta.value = list[variantIdx % list.length];
  if (lbl) lbl.textContent = 'Вариант ' + ((variantIdx % list.length) + 1) + ' из ' + list.length;
  if (notify) toast('Текст обновлён');
}

function copyPost(msg, autoRotate) {
  if (autoRotate) {
    nextPostVariant(false);
  }
  var ta = document.getElementById('post-txt');
  if (!ta) return;
  var fullMsg = msg || ('Текст (вариант №' + (variantIdx + 1) + ') скопирован! Вставьте на стену от имени группы/канала.');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(ta.value).then(function() {
      toast(fullMsg);
    }).catch(function() {
      ta.focus(); ta.select(); document.execCommand('copy');
      toast(fullMsg);
    });
  } else {
    ta.focus(); ta.select(); document.execCommand('copy');
    toast(fullMsg);
  }
}

var THEMES = {
  navy: { a: '#0f172a', b: '#1e3a8a', c: '#38bdf8', d: 'rgba(56,189,248,.24)' },
  green: { a: '#064e3b', b: '#0f172a', c: '#34d399', d: 'rgba(52,211,153,.24)' },
  red: { a: '#450a0a', b: '#1e1b4b', c: '#fb7185', d: 'rgba(251,113,133,.24)' },
  dark: { a: '#18181b', b: '#334155', c: '#fbbf24', d: 'rgba(251,191,36,.24)' }
};

function loadBgPhoto(inp) {
  if (!inp.files || !inp.files[0]) return;
  var r = new FileReader();
  r.onload = function(e) {
    var im = new Image();
    im.onload = function() { bgImg = im; drawCard(); toast('Фото добавлено'); };
    im.src = e.target.result;
  };
  r.readAsDataURL(inp.files[0]);
}

function clearBgPhoto() {
  bgImg = null;
  var el = document.getElementById('bg-photo');
  if (el) el.value = '';
  drawCard();
  toast('Фото убрано');
}

function wrapLines(ctx, txt, x, y, maxW, lh) {
  var words = String(txt).split(' '), line = '', cy = y;
  for (var i = 0; i < words.length; i++) {
    var test = line + words[i] + ' ';
    if (ctx.measureText(test).width > maxW && i > 0) {
      ctx.fillText(line.trim(), x, cy);
      line = words[i] + ' ';
      cy += lh;
    } else {
      line = test;
    }
  }
  ctx.fillText(line.trim(), x, cy);
  return cy + lh;
}

function drawCard() {
  var cv = document.getElementById('cv');
  if (!cv || !cv.getContext) return;
  var ctx = cv.getContext('2d');
  var st = document.getElementById('c-fmt').value === 'st';
  var w = 1080, h = st ? 1920 : 1080;
  cv.width = w; cv.height = h;
  cv.className = st ? 'story' : '';

  var th = THEMES[document.getElementById('c-thm').value] || THEMES.navy;
  if (bgImg) {
    var ir = bgImg.width / bgImg.height, cr = w / h, dw, dh, ox, oy;
    if (ir > cr) { dh = h; dw = h * ir; ox = -(dw - w) / 2; oy = 0; }
    else { dw = w; dh = w / ir; ox = 0; oy = -(dh - h) / 2; }
    ctx.drawImage(bgImg, ox, oy, dw, dh);
    var dim = Number(document.getElementById('bg-dim').value) / 100;
    ctx.fillStyle = 'rgba(10,15,30,' + dim + ')';
    ctx.fillRect(0, 0, w, h);
  } else {
    var g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, th.a); g.addColorStop(1, th.b);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  var top = st ? 240 : 48, bot = st ? 260 : 48, fh = h - top - bot;
  ctx.strokeStyle = 'rgba(255,255,255,.18)';
  ctx.lineWidth = 4;
  ctx.strokeRect(48, top, w - 96, fh);

  ctx.fillStyle = th.c;
  ctx.fillRect(48, top + 70, 14, fh - 210);

  var bdg = document.getElementById('c-bdg').value.trim() || 'ЗАКОН И ВЫПЛАТЫ РФ';
  ctx.font = 'bold 28px sans-serif';
  var bw = Math.min(ctx.measureText(bdg).width + 48, w - 190);
  ctx.fillStyle = th.d;
  ctx.fillRect(96, top + 60, bw, 58);
  ctx.fillStyle = th.c;
  ctx.fillText(bdg, 120, top + 99);

  ctx.fillStyle = '#ffffff';
  ctx.font = st ? 'bold 66px sans-serif' : 'bold 58px sans-serif';
  var ttl = document.getElementById('c-ttl').value.trim() || 'Актуальные выплаты и льготы';
  var ny = wrapLines(ctx, ttl, 96, top + (st ? 235 : 210), w - 192, st ? 84 : 74);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = st ? '400 42px sans-serif' : '400 36px sans-serif';
  var sub = document.getElementById('c-sub').value.trim();
  if (sub) wrapLines(ctx, sub, 96, ny + (st ? 48 : 32), w - 192, st ? 56 : 50);

  var fy = h - bot - 132;
  ctx.fillStyle = 'rgba(15,23,42,.86)';
  ctx.fillRect(96, fy, w - 192, 90);
  ctx.fillStyle = th.c;
  ctx.font = 'bold 31px sans-serif';
  var ftr = document.getElementById('c-ftr').value.trim() || '@zakon_vyplaty_rf';
  ctx.fillText(ftr, 124, fy + 56);
}

function downloadPng() {
  drawCard();
  var cv = document.getElementById('cv');
  var a = document.createElement('a');
  a.download = 'zakon_vyplaty_rf.png';
  a.href = cv.toDataURL('image/png');
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  toast('PNG-карточка скачана');
}

function resetCard() {
  bgImg = null;
  document.getElementById('bg-photo').value = '';
  document.getElementById('bg-dim').value = '65';
  document.getElementById('c-fmt').value = 'sq';
  document.getElementById('c-thm').value = 'navy';
  document.getElementById('c-bdg').value = 'ВАЖНО • ВЫПЛАТЫ И ЛЬГОТЫ РФ';
  document.getElementById('c-ttl').value = 'Новые размеры выплат и компенсаций: кому положено и как оформить заявление';
  document.getElementById('c-sub').value = 'Пошаговый порядок подачи документов через Госуслуги и МФЦ без отказа';
  document.getElementById('c-ftr').value = 'Подробный разбор в Telegram: @zakon_vyplaty_rf';
  variantIdx = 0;
  drawCard();
  syncPost(0);
  toast('Шаблон сброшен');
}

function makeBatch(city, topic, mode) {
  var c = (city || 'РФ').trim();
  var t = (topic || 'объявления').trim();
  var qOpenWall = encodeURIComponent('открытая стена объявления ' + c);
  var qBoard = encodeURIComponent('доска объявлений стена открыта ' + c);
  var qMain = encodeURIComponent(t + ' ' + c);
  var qBenefits = encodeURIComponent('выплаты пособия ' + c);
  var now = Date.now(), res = [];
  if (mode === 'ALL' || mode === 'TG') {
    res.push({ id: now + 1, p: 'TG', c: c, t: 'Открытый чат (аватарка -> @zakon_vyplaty_rf)', n: 'ТГ-чаты объявлений: ' + c + ' (TGStat)', u: 'https://tgstat.ru/chats/search?q=' + qMain, ok: false });
    res.push({ id: now + 2, p: 'TG', c: c, t: 'Выплаты и льготы', n: 'ТГ-группы помощи и выплат: ' + c + ' (Telemetr)', u: 'https://telemetr.me/channels/?q=' + qBenefits, ok: false });
    res.push({ id: now + 3, p: 'TG', c: c, t: t, n: 'Открытые чаты t.me: «' + t + ' ' + c + '»', u: 'https://www.google.com/search?q=' + encodeURIComponent('site:t.me ' + t + ' ' + c), ok: false });
  }
  if (mode === 'ALL' || mode === 'VK') {
    res.push({ id: now + 4, p: 'VK', c: c, t: 'Только открытая стена (не в ЛС!)', n: 'ВК группы с открытой стеной: ' + c, u: 'https://vk.com/search?c%5Bq%5D=' + qOpenWall + '&c%5Bsection%5D=communities', ok: false });
    res.push({ id: now + 5, p: 'VK', c: c, t: 'Доска объявлений (стена открыта)', n: 'ВК доски объявлений (стена открыта): ' + c, u: 'https://vk.com/search?c%5Bq%5D=' + qBoard + '&c%5Bsection%5D=communities', ok: false });
    res.push({ id: now + 6, p: 'VK', c: c, t: 'Обсуждения / Комментарии', n: 'ВК открытые обсуждения выплат: ' + c, u: 'https://vk.com/search?c%5Bq%5D=' + qBenefits + '&c%5Bsection%5D=statuses', ok: false });
  }
  return res;
}

function getDB() {
  try {
    var raw = localStorage.getItem(DB_KEY);
    if (raw) {
      var arr = JSON.parse(raw);
      if (Array.isArray(arr) && arr.length) return arr;
    }
  } catch (e) {}
  var init = makeBatch('Верхний Уфалей', 'объявления', 'ALL')
    .concat(makeBatch('Челябинск', 'объявления', 'ALL'))
    .concat(makeBatch('РФ', 'выплаты пособия', 'ALL'));
  for (var i = 0; i < init.length; i++) init[i].id = 100 + i;
  return init;
}

var db = getDB();

function saveDB() {
  try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch (e) {}
}

function addCityBatch(c, t, m) {
  var items = makeBatch(c, t, m), added = 0;
  for (var i = items.length - 1; i >= 0; i--) {
    var has = false;
    for (var j = 0; j < db.length; j++) { if (db[j].u === items[i].u) has = true; }
    if (!has) { db.unshift(items[i]); added++; }
  }
  saveDB();
  renderDB();
  toast(added > 0 ? 'Добавлено площадок: ' + added : 'Этот город уже есть в базе');
}

function quickCity(c, t) {
  document.getElementById('s-city').value = c;
  document.getElementById('s-top').value = t;
  addCityBatch(c, t, document.getElementById('s-plat').value);
}

function autoFillForm() {
  var c = document.getElementById('s-city').value.trim() || 'РФ';
  var t = document.getElementById('s-top').value.trim() || 'объявления';
  var m = document.getElementById('s-plat').value;
  addCityBatch(c, t, m);
}

function toggleMark(id, val) {
  for (var i = 0; i < db.length; i++) {
    if (db[i].id === id) { db[i].ok = val; break; }
  }
  saveDB();
  renderDB();
}

function delItem(id) {
  db = db.filter(function(x) { return x.id !== id; });
  saveDB();
  renderDB();
  toast('Удалено');
}

function resetMarks() {
  for (var i = 0; i < db.length; i++) db[i].ok = false;
  saveDB();
  renderDB();
  toast('Отметки сброшены');
}

function renderDB() {
  var fp = document.getElementById('f-plat').value;
  var fs = document.getElementById('f-stat').value;
  var box = document.getElementById('db-list');
  var stat = document.getElementById('db-stat');
  if (!box) return;

  var vk = 0, tg = 0, done = 0;
  for (var i = 0; i < db.length; i++) {
    if (db[i].p === 'VK') vk++; else tg++;
    if (db[i].ok) done++;
  }
  stat.innerHTML = 'Всего в базе: <strong>' + db.length + '</strong> • ВК (открытые стены): <strong>' + vk + '</strong> • ТГ: <strong>' + tg + '</strong> • Закинут фотопост: <strong>' + done + ' из ' + db.length + '</strong>';

  var html = '';
  for (var k = 0; k < db.length; k++) {
    var it = db[k];
    if (fp !== 'ALL' && it.p !== fp) continue;
    if (fs === 'YES' && !it.ok) continue;
    if (fs === 'NO' && it.ok) continue;

    var bCls = it.p === 'TG' ? 'b-tg' : 'b-vk';
    var pName = it.p === 'TG' ? 'Telegram' : 'ВКонтакте';
    var senderTip = it.p === 'TG'
      ? 'Чат -> аватарка слева -> канал @zakon_vyplaty_rf'
      : 'На стене группы («Напишите что-нибудь») -> аватарка -> ваша группа ВК';
    html += '<div class="gitem' + (it.ok ? ' done' : '') + '">' +
      '<div style="flex:1 1 250px">' +
        '<div class="gtitle"><span class="bdg ' + bCls + '">' + pName + '</span><a href="' + it.u + '" target="_blank">' + it.n + '</a></div>' +
        '<div class="mut">Город: ' + it.c + ' • ' + senderTip + '</div>' +
      '</div>' +
      '<div class="gact">' +
        '<label class="cpill"><input type="checkbox" ' + (it.ok ? 'checked' : '') + ' onchange="toggleMark(' + it.id + ',this.checked)" /><span>' + (it.ok ? 'Фотопост закинут' : 'Отметить') + '</span></label>' +
        '<button type="button" class="btn btn-sec btn-sm" onclick="copyPost(null, true)">Новый текст + копировать</button>' +
        '<a href="' + it.u + '" target="_blank" class="btn btn-pri btn-sm" onclick="toggleMark(' + it.id + ',true)">Открыть и закинуть</a>' +
        '<button type="button" class="btn btn-err btn-sm" onclick="delItem(' + it.id + ')">Удалить</button>' +
      '</div>' +
    '</div>';
  }
  box.innerHTML = html || '<p class="mut">По выбранному фильтру площадок нет.</p>';
}

drawCard();
syncPost(0);
renderDB();
