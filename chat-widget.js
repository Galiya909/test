/* ИИ-ассистент: чат-виджет для сайта психолога.
 * Подключение: <script src="chat-widget.js" data-endpoint="/api/chat" defer></script>
 * Если сервер недоступен (например, сайт открыт на GitHub Pages без бэкенда),
 * виджет отвечает в простом офлайн-режиме по частым вопросам. */
(function () {
  const script = document.currentScript;
  const ENDPOINT = (script && script.dataset.endpoint) || '/api/chat';
  const GREETING = 'Здравствуйте! Я ИИ-ассистент Галии Аубакировой. Могу рассказать об услугах, формате работы и помочь записаться. Чем помочь?';
  const CRISIS = /суицид|покончить|убить себя|не хочу жить|самоповрежд|порезать себя|умереть/i;
  const CRISIS_TEXT = 'Мне очень жаль, что вам сейчас так тяжело. Пожалуйста, не оставайтесь с этим одни: позвоните прямо сейчас в экстренную службу 112 или на линию психологической помощи вашего региона. Если рядом есть близкий человек, расскажите ему, как вы себя чувствуете. Я ассистент и не могу заменить срочную помощь.';

  const css = `
  .cw-btn{position:fixed;right:22px;bottom:22px;z-index:1000;width:62px;height:62px;border-radius:50%;border:0;background:#9c7a58;color:#fff;font-size:28px;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.18);transition:transform .2s}
  .cw-btn:hover{transform:scale(1.06)}
  .cw-panel{position:fixed;right:22px;bottom:96px;z-index:1000;width:min(380px,calc(100vw - 32px));height:min(560px,calc(100vh - 130px));background:#fff;border-radius:18px;box-shadow:0 18px 50px rgba(0,0,0,.2);display:none;flex-direction:column;overflow:hidden;font-family:Inter,system-ui,sans-serif}
  .cw-panel.open{display:flex}
  .cw-head{background:#9c7a58;color:#fff;padding:14px 18px;display:flex;justify-content:space-between;align-items:center}
  .cw-head b{display:block;font-size:1rem}.cw-head small{opacity:.85;font-size:.78rem}
  .cw-close{background:none;border:0;color:#fff;font-size:22px;cursor:pointer}
  .cw-body{flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:10px;background:#f6eee2}
  .cw-msg{max-width:85%;padding:10px 14px;border-radius:14px;font-size:.93rem;line-height:1.45;white-space:pre-wrap;word-wrap:break-word}
  .cw-bot{background:#fff;align-self:flex-start;border-bottom-left-radius:4px;box-shadow:0 2px 6px rgba(0,0,0,.05)}
  .cw-user{background:#9c7a58;color:#fff;align-self:flex-end;border-bottom-right-radius:4px}
  .cw-typing{opacity:.6;font-style:italic}
  .cw-quick{display:flex;flex-wrap:wrap;gap:6px;padding:0 16px 10px;background:#f6eee2}
  .cw-quick button{border:1px solid #9c7a58;background:#fff;color:#6e5039;border-radius:999px;padding:6px 12px;font-size:.8rem;cursor:pointer}
  .cw-form{display:flex;gap:8px;padding:12px;border-top:1px solid #eee;background:#fff}
  .cw-form textarea{flex:1;resize:none;border:1px solid #ddd5c9;border-radius:12px;padding:10px 12px;font:inherit;font-size:.93rem;max-height:100px}
  .cw-form button{border:0;background:#9c7a58;color:#fff;border-radius:12px;padding:0 16px;cursor:pointer;font-size:18px}
  .cw-form button:disabled{opacity:.5;cursor:default}
  .cw-foot{font-size:.7rem;color:#999;text-align:center;padding:0 12px 8px;background:#fff}`;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  const btn = el('button', 'cw-btn', '💬');
  btn.setAttribute('aria-label', 'Открыть чат с ассистентом');
  const panel = el('div', 'cw-panel');
  panel.innerHTML = `
    <div class="cw-head"><div><b>ИИ-ассистент</b><small>Ответит на вопросы и поможет записаться</small></div>
      <button class="cw-close" aria-label="Закрыть">×</button></div>
    <div class="cw-body"></div>
    <div class="cw-quick">
      <button>С чем вы работаете?</button><button>Как записаться?</button><button>Сколько стоит?</button><button>Как проходит онлайн?</button>
    </div>
    <form class="cw-form"><textarea rows="1" placeholder="Напишите сообщение…" maxlength="1000"></textarea><button type="submit" aria-label="Отправить">➤</button></form>
    <div class="cw-foot">Ассистент — ИИ, он не заменяет психолога. Не пишите здесь фамилию, контакты и подробности о здоровье. В экстренной ситуации звоните 112. <a href="privacy.html" target="_blank" style="color:inherit">Политика данных</a></div>`;
  document.body.append(btn, panel);

  const body = panel.querySelector('.cw-body');
  const form = panel.querySelector('.cw-form');
  const input = form.querySelector('textarea');
  const send = form.querySelector('button');
  const quick = panel.querySelector('.cw-quick');
  const history = [];
  let started = false;

  function el(tag, cls, text) { const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; return e; }
  function add(role, text) {
    const m = el('div', 'cw-msg ' + (role === 'user' ? 'cw-user' : 'cw-bot'), text);
    body.appendChild(m); body.scrollTop = body.scrollHeight; return m;
  }
  function open() {
    panel.classList.add('open');
    if (!started) { add('assistant', GREETING); started = true; }
    input.focus();
  }
  btn.onclick = () => panel.classList.contains('open') ? panel.classList.remove('open') : open();
  panel.querySelector('.cw-close').onclick = () => panel.classList.remove('open');
  document.querySelectorAll('[data-open-chat]').forEach(b => b.addEventListener('click', open));
  quick.querySelectorAll('button').forEach(b => b.onclick = () => { ask(b.textContent); });
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
  form.onsubmit = e => { e.preventDefault(); const t = input.value.trim(); if (t) ask(t); };

  async function ask(text) {
    input.value = ''; quick.style.display = 'none';
    add('user', text);
    history.push({ role: 'user', content: text });
    if (CRISIS.test(text)) { add('assistant', CRISIS_TEXT); history.push({ role: 'assistant', content: CRISIS_TEXT }); return; }
    send.disabled = true;
    const typing = add('assistant', 'Печатает…'); typing.classList.add('cw-typing');
    let reply;
    try {
      const r = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: history.slice(-20) }) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const data = await r.json();
      reply = data.reply;
      if (!reply) throw new Error('empty');
    } catch (err) {
      reply = offline(text);
    }
    typing.remove();
    add('assistant', reply);
    history.push({ role: 'assistant', content: reply });
    send.disabled = false; input.focus();
  }

  // Простые ответы, если сервер ИИ недоступен
  function offline(q) {
    q = q.toLowerCase();
    if (/услуг|помога|запрос|с чем/.test(q)) return 'Галия работает с тревогой и депрессией, РПП, самоповреждениями, суицидальным поведением, ПРЛ, ПТСР и КПТСР, выгоранием и отношениями подростков и взрослых. Подробнее — в разделе «С чем я работаю».';
    if (/запис|время|свобод/.test(q)) return 'Нажмите кнопку «Записаться» — откроется WhatsApp с готовым приветствием. Или напишите на номер 8 775 454 04 54.';
    if (/стоим|цен|сколько/.test(q)) return 'Цены указаны в разделе «Цены»: например, первичная диагностика для взрослых — 70 000 ₸, сессия — 60 000 ₸.';
    if (/онлайн|zoom|видео/.test(q)) return 'Онлайн-сессия проходит по видеосвязи. Нужны наушники, стабильный интернет и место, где вас никто не услышит.';
    if (/конфиденц|тайн/.test(q)) return 'Всё, что вы рассказываете, конфиденциально, кроме ситуаций угрозы жизни и безопасности.';
    return 'Спасибо за вопрос! Сейчас я отвечаю в упрощённом режиме. Напишите Галии в WhatsApp по номеру 8 775 454 04 54 — она ответит лично.';
  }
})();
