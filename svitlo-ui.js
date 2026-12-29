// Сторінка датчика «Світло». Вбудовується в прошивку (web_server js_include), працює без інтернету.
(function () {
  'use strict';

  var N = {
    power: 'binary_sensor/Світло',
    hasTok: 'binary_sensor/Токен бота задано',
    hasPass: 'binary_sensor/Пароль сторінки задано',
    pass: 'text/Пароль сторінки',
    hakey: 'text_sensor/Ключ для Home Assistant',
    upd: 'update/Оновлення прошивки',
    updOn: 'switch/Перевіряти оновлення',
    updNow: 'button/Перевірити оновлення',
    quiet: 'switch/Тихі години (quiet)',
    rem: 'switch/Попередження за графіком (remind)',
    chg: 'switch/Зміна графіка (schchg)',
    kb: 'switch/Кнопки в чаті (kb)',
    qfrom: 'number/Тихо з години (from)',
    qto: 'number/Тихо до години (to)',
    volt: 'sensor/Напруга живлення',
    base: 'sensor/Звичайний рівень (база)',
    rssi: 'sensor/Сигнал Wi-Fi',
    since: 'text_sensor/Стан з (unix)',
    last: 'text_sensor/Останнє відключення',
    sched: 'text_sensor/Графік',
    jrn: 'text_sensor/Журнал відключень',
    tg: 'text_sensor/Telegram стан',
    ip: 'text_sensor/IP-адреса',
    ver: 'text_sensor/Версія прошивки',
    ssid: 'text_sensor/Мережа Wi-Fi',
    build: 'text_sensor/Збірка (build)',
    chip: 'sensor/Температура чипа (chip)',
    uptime: 'sensor/Час роботи (uptime)',
    heap: 'sensor/Вільна RAM',
    naps: 'sensor/Циклів сну (naps)',
    rst: 'text_sensor/Причина перезапуску (reset)',
    dl1: 'text_sensor/Журнал розряду 1 (dlog1)',
    dl2: 'text_sensor/Журнал розряду 2 (dlog2)',
    dl3: 'text_sensor/Журнал розряду 3 (dlog3)',
    ev1: 'text_sensor/Журнал подій 1 (ev1)',
    ev2: 'text_sensor/Журнал подій 2 (ev2)',
    ev3: 'text_sensor/Журнал подій 3 (ev3)',
    thr: 'number/Поріг просідання',
    token: 'text/Telegram: токен бота',
    chat: 'text/Telegram: Chat ID',
    place: 'text/Назва місця',
    group: 'text/Графік: черга',
    region: 'select/Графік: регіон',
    test: 'button/Надіслати тест у Telegram',
    restart: 'button/Перезапуск',
    reset: 'button/Скинути всі налаштування'
  };

  var S = {};               // стан сутностей за id
  var trace = [];           // [{t, v}] напруга за останні 10 хв
  var online = false;
  var t0 = Date.now();
  var editing = {};         // поля, які користувач зараз редагує: не перезаписувати
  var opened = false;       // розділи налаштувань розкрито за станом один раз
  var offAt = 0;            // коли зник зв'язок зі сторінкою датчика
  var lastEv = 0;           // коли прийшла остання подія від датчика
  var noPower = false;      // датчик стежить і світла немає
  var fwBusy = false;       // іде завантаження прошивки з файлу
  var jrnAll = false;       // журнал показано повністю

  var CHEV = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1 1.5l5 5 5-5' fill='none' stroke='%237C8A96' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\")";

  // ---------- стилі ----------
  var css = `
:root{
  --day:#E6ECF0; --card:#fff; --ink:#13212C; --mute:#5B6B78; --line:#DCE3E8;
  --lamp:#F0A92B; --lamp-hi:#FFD27A; --lamp-ink:#2A1A00; --glow:rgba(240,169,43,.38);
  --night:#15193A; --night-2:#1E2350; --night-ink:#DDE1FF; --night-mute:#8C93C9;
  --ok:#2E8F62; --bad:#C2353A; --edge:#9AA8B4;
  --disp:"Bahnschrift","DIN Alternate","Roboto Condensed","Arial Narrow",system-ui,sans-serif;
  --body:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
  --mono:ui-monospace,"Cascadia Mono","SF Mono",Menlo,Consolas,monospace;
}
body.dark{--day:#15193A;--card:#1E2350;--ink:#DDE1FF;--mute:#8C93C9;--line:rgba(255,255,255,.1);--bad:#FF8589;--edge:rgba(255,255,255,.4)}
*{box-sizing:border-box}
html,body{margin:0}
body{background:var(--day);color:var(--ink);font:15px/1.5 var(--body);transition:background-color 1.2s ease,color 1.2s ease;-webkit-text-size-adjust:100%}
[hidden]{display:none!important}
.wrap{max-width:560px;margin:0 auto;padding:18px 16px 56px}
header{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin:4px 4px 14px}
.place{font:600 24px/1.1 var(--disp);font-stretch:condensed;letter-spacing:.01em;margin:0}
.link{font-size:12px;display:flex;align-items:center;gap:6px;color:var(--mute);white-space:nowrap}
.dot{width:8px;height:8px;border-radius:50%;background:var(--ok);flex:none}
.dot.off{background:var(--bad)}
.dot.warn{background:var(--lamp)}

/* ---- головна картка: «лампа» ---- */
.lamp{position:relative;border-radius:24px;padding:24px 22px 22px;background:var(--lamp);color:var(--lamp-ink);overflow:hidden;
  box-shadow:0 18px 50px -14px var(--glow);transition:background-color 1.2s ease,box-shadow 1.2s ease,color 1.2s ease}
.lamp::before{content:"";position:absolute;right:-70px;top:-110px;width:300px;height:300px;border-radius:50%;
  background:radial-gradient(circle,var(--lamp-hi) 0%,rgba(255,210,122,0) 70%);transition:opacity 1.2s}
.lamp>*{position:relative}
body.dark .lamp{background:var(--night-2);color:var(--night-ink);box-shadow:inset 0 0 0 1px rgba(255,255,255,.07)}
body.dark .lamp::before{opacity:0}
.lamp.wait{background:var(--card);color:var(--ink);box-shadow:inset 0 0 0 1.5px var(--line)}
.lamp.wait::before{opacity:0}
.lamp.fault{box-shadow:inset 0 0 0 2px var(--bad)}
.state{font:700 clamp(46px,15vw,72px)/.9 var(--disp);font-stretch:condensed;letter-spacing:-.01em;text-transform:uppercase;margin:0;overflow-wrap:anywhere}
.lamp.wait .state{font-size:clamp(30px,9vw,40px);line-height:1}
.sub{margin:10px 0 0;font-size:16px;opacity:.82}
.plan{margin-top:22px;padding-top:16px;border-top:1px solid rgba(42,26,0,.18)}
body.dark .plan,.lamp.wait .plan{border-color:var(--line)}
.next{margin:0 0 12px;font-size:15px}
.next b{font-weight:650}
.bar{position:relative;height:26px;border-radius:8px;background:rgba(255,255,255,.55);overflow:hidden}
.bar .off{position:absolute;top:0;bottom:0;background:var(--lamp-ink)}
.bar .now{position:absolute;top:0;bottom:0;width:3px;margin-left:-1px;background:var(--bad);box-shadow:0 0 0 1.5px rgba(255,255,255,.9)}
body.dark .bar,.lamp.wait .bar{background:var(--lamp)}
body.dark .bar .off{background:#0A0C22}
.lamp.wait .bar .off{background:var(--night)}
.ticks{position:relative;font:11px var(--mono)}
.mark{position:absolute;line-height:13px;white-space:nowrap;opacity:.85}
.pin{position:absolute;top:0;width:1px;background:currentColor;opacity:.45}
.tom{margin:10px 0 0;font-size:13px;opacity:.8}
.addplan{margin-top:18px;font-size:14px;opacity:.85}
.tgwarn{margin-top:18px;padding:12px 14px;border-radius:14px;background:rgba(255,255,255,.72);color:var(--ink);font-size:15px;font-weight:600}
body.dark .tgwarn,.lamp.wait .tgwarn{background:var(--day)}
.tgwarn button.lnk{text-decoration-color:var(--bad)}

/* ---- картки ---- */
.card{margin-top:16px;background:var(--card);border-radius:20px;transition:background-color 1.2s ease}
.pad{padding:18px 20px}
h2{font:600 19px/1.2 var(--disp);font-stretch:condensed;margin:0;letter-spacing:.01em}
.eyebrow{font:600 12px var(--body);letter-spacing:.08em;text-transform:uppercase;color:var(--mute);margin:26px 6px 0}
.hint{font-size:13px;color:var(--mute);margin:6px 0 12px}
.meta{font-size:13px;color:var(--mute)}
.headrow{display:flex;justify-content:space-between;align-items:baseline;gap:12px}
.headrow span{font-size:13px;color:var(--mute);text-align:right}
.headrow span b{color:var(--ink);font-weight:650}

ul.jrn{list-style:none;margin:12px 0 0;padding:0}
ul.jrn li{display:grid;grid-template-columns:1fr auto;gap:10px;padding:9px 0;border-top:1px solid var(--line);font:13px var(--mono);align-items:baseline}
ul.jrn li.day{display:block;font:600 12px var(--body);letter-spacing:.06em;text-transform:uppercase;color:var(--mute);padding:14px 0 4px;border-top:0}
ul.jrn li.day:first-child{padding-top:2px}
ul.jrn li b{font:600 13px var(--body)}
.more{margin-top:10px}

/* ---- налаштування: один блок, розділи розкриваються ---- */
details.sec{border-top:1px solid var(--line)}
details.sec:first-child{border-top:0}
details.sec>summary{display:flex;align-items:center;gap:12px;padding:16px 20px;cursor:pointer;list-style:none;border-radius:20px}
summary::-webkit-details-marker{display:none}
details.sec>summary .t{font-weight:600;flex:none}
details.sec>summary .v{flex:1;min-width:0;font-size:13px;color:var(--mute);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:flex;justify-content:flex-end;align-items:center;gap:7px}
details.sec>summary::after{content:"";flex:none;width:12px;height:8px;background:${CHEV} no-repeat center;transition:transform .18s}
details.sec[open]>summary::after{transform:rotate(180deg)}
details.sec>.body{padding:0 20px 20px}
details.sec>.body>.hint:first-child{margin-top:0}

details.help{margin-top:10px}
details.help>summary{display:inline-flex;align-items:center;gap:8px;cursor:pointer;font-size:13px;color:var(--mute);list-style:none;min-height:44px}
details.help>summary::before{content:"";width:12px;height:8px;background:${CHEV} no-repeat center;transform:rotate(-90deg);transition:transform .18s}
details.help[open]>summary::before{transform:none}
details.help ol{margin:8px 0 0;padding-left:20px;font-size:14px}

ol.steps{list-style:none;margin:0;padding:0;counter-reset:s}
ol.steps>li{counter-increment:s;position:relative;padding:12px 0 12px 40px;border-top:1px solid var(--line)}
ol.steps>li:first-child{border-top:0;padding-top:2px}
ol.steps>li::before{content:counter(s);position:absolute;left:0;top:12px;width:26px;height:26px;border-radius:50%;
  display:grid;place-items:center;font:600 13px var(--disp);border:1.5px solid var(--line);color:var(--mute)}
ol.steps>li:first-child::before{top:2px}
ol.steps>li.done::before{content:"";background:var(--ok) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='10' viewBox='0 0 12 10'%3E%3Cpath d='M1 5l3.5 3.5L11 1.5' fill='none' stroke='%23fff' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") no-repeat center;border-color:var(--ok)}
ol.steps>li.now::before{border-color:var(--lamp);color:var(--lamp-ink);background:var(--lamp)}
.st{font-weight:600}

.row{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;align-items:center}
input[type=text],input[type=password],select{font:15px var(--body);padding:11px 12px;border-radius:12px;border:1.5px solid var(--edge);background-color:var(--card);color:var(--ink)}
input[type=text],input[type=password]{flex:1 1 200px;min-width:0}
input.mono{font-family:var(--mono)}
input.mono::placeholder{font-family:var(--body)}
select{width:100%;padding-right:40px;-webkit-appearance:none;appearance:none;background-image:${CHEV};background-repeat:no-repeat;background-position:right 14px center;text-overflow:ellipsis}
input:focus,select:focus{outline:none;border-color:var(--ink);box-shadow:0 0 0 3px var(--glow)}
button,.pick{font:600 15px var(--body);padding:11px 16px;border-radius:12px;border:1.5px solid transparent;cursor:pointer}
button{background:var(--ink);color:var(--card)}
button.ghost,.pick{background:transparent;color:var(--ink);border-color:var(--line)}
button.danger{background:transparent;color:var(--bad);border-color:var(--bad)}
a.lnk{font-weight:600;color:inherit;text-decoration:underline;text-decoration-color:var(--lamp);text-decoration-thickness:2px;text-underline-offset:3px}
button.lnk{background:none;border:0;padding:12px 0;margin:-12px 0;border-radius:0;font:inherit;font-weight:600;color:inherit;text-decoration:underline;text-decoration-color:var(--lamp);text-decoration-thickness:2px;text-underline-offset:3px}
.lamp button.lnk{text-decoration-color:currentColor}
button:focus-visible,summary:focus-visible,.vh:focus-visible+.pick,a:focus-visible,.chk input:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
button:disabled{opacity:.45;cursor:default}
.quiet{align-items:center;gap:10px;margin-top:10px}
.quiet select{flex:1;min-width:0}
.chk{display:flex;align-items:center;gap:10px;margin-top:10px;min-height:44px;font-weight:600;cursor:pointer}
.chk.small{font-weight:400;font-size:14px;margin-top:4px}
.danger-zone{margin-top:14px;padding:14px;border-radius:14px;box-shadow:inset 0 0 0 1.5px var(--bad)}
.danger-zone p{margin:0 0 12px}
button.danger-solid{background:var(--bad);color:#fff}
.chk input{width:20px;height:20px;accent-color:var(--lamp);flex:none}
.vh{position:absolute;width:1px;height:1px;opacity:0;overflow:hidden}
.fname{flex:1 1 120px;min-width:0;font:13px var(--mono);color:var(--mute);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pulse{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--lamp);margin-right:8px;animation:p 1.4s ease-in-out infinite}
@keyframes p{0%,100%{opacity:.25}50%{opacity:1}}
.err{color:var(--bad);font-weight:600}
.range{display:flex;align-items:center;gap:12px}
.range input{flex:1;accent-color:var(--lamp)}
.range output{font:14px var(--mono);min-width:56px;text-align:right}
.chart{display:block;width:100%;height:90px;margin-top:14px;color:var(--ink)}
.chart .ln{fill:none;stroke:currentColor;stroke-width:2;stroke-linejoin:round;stroke-linecap:round}
.chart .th{stroke:currentColor;stroke-width:1;stroke-dasharray:4 4;opacity:.5}
.chart text{font:11px var(--mono);fill:currentColor;opacity:.65}
dl{display:grid;grid-template-columns:auto 1fr;gap:5px 16px;margin:12px 0 0;font-size:13px}
dt{color:var(--mute)} dd{margin:0;font-family:var(--mono);text-align:right}
.toast{position:fixed;left:50%;bottom:20px;transform:translateX(-50%) translateY(20px);opacity:0;background:#13212C;color:#fff;
  padding:11px 16px;border-radius:12px;font-size:14px;transition:all .25s;pointer-events:none;max-width:90vw;z-index:9}
.toast.on{opacity:1;transform:translateX(-50%) translateY(0)}

/* широкий екран: зліва стан і журнал, справа налаштування */
@media (min-width:920px){
  .wrap{max-width:1120px;padding:32px 32px 64px}
  header{margin-bottom:20px}
  .place{font-size:30px}
  .cols{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:28px;align-items:start}
  .lamp{padding:36px 34px 30px}
  .state{font-size:clamp(72px,8vw,116px)}
  .lamp.wait .state{font-size:52px}
  .sub{font-size:19px}
  .plan{margin-top:34px}
  .bar{height:32px}
  .right .eyebrow{margin-top:4px}
}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
`;

  // ---------- утиліти ----------
  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function val(id) { var e = S[id]; return e ? e.value : undefined; }
  function num(id) { var v = parseFloat(val(id)); return isNaN(v) ? null : v; }
  function str(id) { var v = val(id); return v == null ? '' : String(v); }
  function setHTML(el, html) { if (el.__h !== html) { el.__h = html; el.innerHTML = html; } }
  function setText(el, t) { if (el.textContent !== t) el.textContent = t; }
  function post(id, action, value) {
    var i = id.indexOf('/');
    var url = '/' + id.slice(0, i) + '/' + encodeURIComponent(id.slice(i + 1)) + '/' + action +
      (value !== undefined ? '?value=' + encodeURIComponent(value) : '');
    return fetch(url, { method: 'POST', body: '' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r; });
  }
  var toastT;
  function toast(msg) {
    var t = $('#toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, 3400);
  }
  function noAnswer() { toast('Датчик не відповів. Спробуйте ще раз.'); }
  function p2(n) { return ('0' + n).slice(-2); }
  function hhmm(ts) { var d = new Date(ts * 1000); return p2(d.getHours()) + ':' + p2(d.getMinutes()); }
  // «19:33», «учора 19:33» або «19.12 19:33»: час без дати вводить в оману, коли стан тримається з учора
  function dayTime(ts) {
    var d = new Date(ts * 1000), t0 = new Date(); t0.setHours(0, 0, 0, 0);
    var day = Math.floor((t0.getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86400000 + 0.5);
    return (day <= 0 ? '' : day === 1 ? 'учора ' : p2(d.getDate()) + '.' + p2(d.getMonth() + 1) + ' ') + hhmm(ts);
  }
  function hm(m) { if (m === 1440) return '24:00'; m = m % 1440; return p2(Math.floor(m / 60)) + ':' + p2(m % 60); }
  function ymd(d) { return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }
  function dur(sec) {
    sec = Math.max(0, Math.round(sec));
    if (sec < 60) return 'менше хвилини';
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), d = Math.floor(h / 24);
    if (d > 0) return d + ' д ' + (h % 24) + ' год';
    return (h ? h + ' год ' : '') + m + ' хв';
  }
  function signal(r) { return r == null ? '' : r > -60 ? 'сигнал добрий' : r > -72 ? 'сигнал нормальний' : 'сигнал слабкий'; }

  // ---------- значок вкладки ----------
  var favState = null;
  function favicon(on) {
    if (favState === on) return; favState = on;
    var bolt = "M38 7 15 37h14l-4 20 24-31H35z";
    var svg = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'>" + (on
      ? "<defs><radialGradient id='g' cx='78%' cy='12%' r='75%'><stop offset='0' stop-color='#FFE3A6'/><stop offset='.55' stop-color='#F0A92B'/><stop offset='1' stop-color='#E0931A'/></radialGradient></defs>" +
        "<rect width='64' height='64' rx='15' fill='url(#g)'/><path d='" + bolt + "' fill='#2A1A00'/>"
      : "<rect width='64' height='64' rx='15' fill='#1E2350'/><rect x='1' y='1' width='62' height='62' rx='14' fill='none' stroke='#3A4080' stroke-width='2'/>" +
        "<path d='" + bolt + "' fill='none' stroke='#8C93C9' stroke-width='3.5' stroke-linejoin='round'/>") + "</svg>";
    var l = document.querySelector('link[rel="icon"]');
    if (!l) { l = document.createElement('link'); l.rel = 'icon'; l.type = 'image/svg+xml'; document.head.appendChild(l); }
    l.href = 'data:image/svg+xml,' + encodeURIComponent(svg);
  }

  // ---------- розмітка ----------
  function build() {
    document.title = 'Світло';
    favicon(true);
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    var m = document.createElement('meta'); m.name = 'viewport'; m.content = 'width=device-width,initial-scale=1'; document.head.appendChild(m);
    document.body.innerHTML = `
<div class="wrap">
  <header>
    <h1 class="place" id="place">Світло</h1>
    <div class="link"><span class="dot off" id="dot"></span><span id="linktxt">підключаюсь…</span></div>
  </header>

  <div class="cols">
    <div class="left">
      <div class="lamp wait" id="lamp">
        <p class="state" id="state" aria-live="polite">…</p>
        <p class="sub" id="sub" aria-live="polite">&nbsp;</p>
        <div class="tgwarn" id="tgwarn" hidden></div>
        <div class="plan" id="plan" hidden></div>
        <div class="addplan" id="addplan" hidden><button class="lnk" type="button" id="b-addplan">Додати графік відключень</button><span id="addplan-rem">. Попереджатиму за 30 хвилин.</span></div>
      </div>

      <div class="card pad" id="jrn-card">
        <div class="headrow"><h2>Журнал відключень</h2><span id="jrn-sum"></span></div>
        <div id="jrn-body"></div>
      </div>
    </div>

    <div class="right">
      <p class="eyebrow">Налаштування</p>
      <div class="card">
        <details class="sec" id="d-tg">
          <summary><span class="t">Сповіщення в Telegram</span><span class="v" id="v-tg"></span></summary>
          <div class="body">
            <ol class="steps">
              <li id="s-wifi" class="done"><div class="st">Wi-Fi</div><div class="meta" id="wifi-meta"></div></li>
              <li id="s-bot"><div class="st">Ваш бот</div><div id="bot-body"></div></li>
              <li id="s-chat"><div class="st">Ваш чат</div><div id="chat-body"></div></li>
            </ol>
            <div class="row"><button id="b-test" type="button">Надіслати тест</button><span class="meta" id="tgstat"></span></div>
            <p class="hint" style="margin:12px 0 0">Перемикачі нижче зберігаються одразу.</p>
            <p class="hint" style="margin:12px 0 0">Напишіть боту <b>/status</b>, і він відповість, чи є світло зараз.</p>
            <label class="chk"><input type="checkbox" id="i-kb"><span>Кнопки в чаті з ботом</span></label>
            <p class="hint" style="margin:6px 0 0">Під полем вводу з'являться кнопки «Чи є світло?», «Графік» і «Журнал», щоб не набирати команди.</p>
            <label class="chk"><input type="checkbox" id="i-quiet"><span>Вночі без звуку</span></label>
            <div class="row quiet" id="quiet-row" hidden><span>з</span><select id="i-qfrom" aria-label="Тихо з"></select><span>до</span><select id="i-qto" aria-label="Тихо до"></select></div>
            <p class="hint" id="quiet-hint" style="margin:10px 0 0" hidden>У ці години повідомлення приходять як завжди, але телефон не дзвенить і не вібрує.</p>
          </div>
        </details>

        <details class="sec" id="d-sch">
          <summary><span class="t">Графік відключень</span><span class="v" id="v-sch"></span></summary>
          <div class="body">
            <p class="hint">Графік відключень для вашої черги. Є для Києва, Київської області, Дніпра і Запоріжжя.</p>
            <form id="f-sch">
              <select id="i-region" aria-label="Регіон"></select>
              <div class="row" id="grp-row"><input type="text" class="mono" id="i-group" maxlength="8" inputmode="decimal" placeholder="Номер черги" autocomplete="off" aria-label="Номер черги"><button type="submit">Зберегти</button></div>
              <p class="hint err" id="grp-unsaved" style="margin:10px 0 0" hidden>Введіть номер черги і натисніть «Зберегти».</p>
              <p class="hint" id="grp-hint" style="margin:10px 0 0">Номер черги є на сайті або в застосунку вашого постачальника, шукайте за своєю адресою.</p>
            </form>
            <label class="chk" id="rem-row" hidden><input type="checkbox" id="i-rem"><span>Попереджати в Telegram за 30 хвилин до відключення</span></label>
            <label class="chk" id="chg-row" hidden><input type="checkbox" id="i-chg"><span>Повідомляти в Telegram, коли графік змінився</span></label>
          </div>
        </details>

        <details class="sec" id="d-place">
          <summary><span class="t">Назва місця</span><span class="v" id="v-place"></span></summary>
          <div class="body">
            <p class="hint">Стоїть на початку кожного сповіщення: «<span id="ex-place">Дім</span>: світло зникло о 14:32». До 20 українських літер.</p>
            <form class="row" id="f-place" style="margin-top:0"><input type="text" id="i-place" maxlength="40" autocomplete="off" aria-label="Назва місця"><button type="submit" id="b-place">Зберегти</button></form>
            <p class="hint err" id="place-long" style="margin:10px 0 0" hidden>Назва задовга, скоротіть її.</p>
          </div>
        </details>

        <details class="sec" id="d-pass">
          <summary><span class="t">Пароль сторінки</span><span class="v" id="v-pass"></span></summary>
          <div class="body" id="pass-body"></div>
        </details>

        <details class="sec" id="d-ha">
          <summary><span class="t">Home Assistant</span><span class="v" id="v-ha"></span></summary>
          <div class="body">
            <p class="hint">Датчик можна додати в Home Assistant через інтеграцію ESPHome. Коли Home Assistant попросить ключ шифрування, вставте цей:</p>
            <div class="row" style="margin-top:0"><input type="text" class="mono" id="i-hakey" readonly aria-label="Ключ шифрування" spellcheck="false"><button type="button" id="b-hakey">Копіювати</button></div>
            <p class="hint" style="margin:10px 0 0">Ключ є лише в цьому датчику. Хто його не знає, не прочитає з датчика токен бота і не змінить налаштування. Щоб ключ бачили тільки ви, поставте пароль на сторінку. Після скидання налаштувань ключ буде новий.</p>
          </div>
        </details>

        <details class="sec" id="d-sens" hidden>
          <summary><span class="t">Інженерне</span><span class="v" id="v-sens"></span></summary>
          <div class="body">
            <p class="hint">Наскільки має впасти напруга живлення, щоб датчик вирішив, що світла немає. Менше значення: реагує швидше, але може спрацювати від стрибка напруги.</p>
            <div class="range"><input type="range" id="i-thr" min="0.05" max="1" step="0.05" aria-label="Чутливість"><output id="o-thr">0.20 В</output></div>
            <svg class="chart" id="chart" viewBox="0 0 300 90" aria-hidden="true"></svg>
            <p class="meta" style="margin:2px 0 0">Напруга живлення за останні 10 хвилин</p>
            <dl id="diag"></dl>
            <div class="row" style="margin-top:14px"><button type="button" id="b-log">Завантажити журнал</button><button type="button" id="b-logs" hidden>Поділитися</button></div>
            <p class="hint" style="margin:8px 0 0">Файл із показниками датчика та журналами, щоб надіслати розробнику. Токена бота, чату, пароля, назви мережі та місця в ньому немає.</p>
          </div>
        </details>

        <details class="sec" id="d-fw">
          <summary><span class="t">Оновлення</span><span class="v" id="v-fw"></span></summary>
          <div class="body">
            <div id="upd-body"></div>
            <label class="chk"><input type="checkbox" id="i-upd"><span>Перевіряти, чи є нова версія</span></label>
            <p class="hint" style="margin:6px 0 0">Двічі на добу датчик питає в GitHub номер останньої версії. Сам нічого не встановлює, лише після вашого «Оновити». Якщо вимкнете, датчик нікуди не звертатиметься. Wi-Fi, бот і чат після оновлення збережуться.</p>
            <details class="help"><summary>Для досвідчених: оновити з файлу</summary>
              <p class="hint" style="margin:6px 0 0">Файл беріть на сторінці <a href="https://github.com/casper237/svitlo/releases/latest" target="_blank" rel="noopener">github.com/casper237/svitlo</a>, у розділі Assets. Потрібен той, що закінчується на <b>.ota.bin</b>.</p>
              <form class="row" id="f-ota">
                <input type="file" name="update" id="i-fw" accept=".bin" class="vh">
                <label for="i-fw" class="pick">Обрати файл</label>
                <span class="fname" id="fw-name">Файл не обрано</span>
                <button type="submit" id="b-fw" disabled>Оновити</button>
              </form>
            </details>
            <p class="hint err" id="upd-nopower" style="margin:10px 0 0" hidden>Оновлення можливе, коли є світло.</p>
          </div>
        </details>

        <details class="sec" id="d-reset">
          <summary><span class="t">Перезапуск і скидання</span><span class="v"></span></summary>
          <div class="body">
            <p class="hint">Перезапуск нічого не стирає. Датчик знову буде на зв'язку за пів хвилини.</p>
            <div class="row" style="margin-top:0"><button class="ghost" id="b-restart" type="button">Перезапустити</button></div>
            <p class="hint" style="margin:22px 0 0"><button class="lnk" type="button" id="a-reset">Скинути всі налаштування…</button></p>
            <div class="danger-zone" id="reset-zone" hidden>
              <p>Скидання стирає всі налаштування: Wi-Fi, бота, чат, пароль, назву, графік і журнал. Ключ для Home Assistant буде новий. Датчик знову створить мережу «Svitlo-Setup».</p>
              <p class="hint">Те саме робить кнопка в отворі корпусу: натисніть її скріпкою і тримайте 10 секунд.</p>
              <div class="row" style="margin-top:0"><button class="danger-solid" id="b-reset" type="button" disabled>Так, стерти все</button><button class="ghost" id="b-reset-no" type="button">Скасувати</button></div>
            </div>
          </div>
        </details>
      </div>
    </div>
  </div>
</div>
<div class="toast" id="toast" role="status"></div>`;

    $('#b-addplan').onclick = function () { openSec('#d-sch'); };
    $('#tgwarn').onclick = function (e) { if (e.target.tagName === 'BUTTON') openSec('#d-tg'); };
    $('#b-test').onclick = function () {
      post(N.test, 'press').then(function () { toast('Тест надіслано, перевірте Telegram'); }, noAnswer);
    };

    $('#f-place').onsubmit = function (e) {
      e.preventDefault(); var v = $('#i-place').value.trim();
      if (!v) { toast('Вкажіть назву, наприклад «Дім»'); return; }
      // датчик рахує байти (40), а українська літера займає 2 байти
      if (unescape(encodeURIComponent(v)).length > 40) { toast('Назва задовга, скоротіть її'); return; }
      post(N.place, 'set', v).then(function () { editing.place = false; toast('Назву збережено'); }, noAnswer);
    };
    $('#i-place').oninput = function () {
      editing.place = true;
      var long = unescape(encodeURIComponent(this.value.trim())).length > 40;
      $('#place-long').hidden = !long; $('#b-place').disabled = long;
    };

    var reg = $('#i-region');
    reg.onchange = function () {
      editing.sch = true; grpVis();
      if (reg.value === 'Вимкнено') post(N.region, 'set?option=' + encodeURIComponent(reg.value)).then(function () { editing.sch = false; toast('Графік вимкнено'); }, noAnswer);
    };
    $('#i-group').oninput = function () { editing.sch = true; grpVis(); };
    $('#f-sch').onsubmit = function (e) {
      e.preventDefault();
      var g = $('#i-group').value.trim().replace(',', '.');
      if (reg.value === 'Вимкнено') return;
      if (!/^\d{1,2}\.\d$/.test(g)) { toast('Черга виглядає як 2.1: число, крапка, число'); return; }
      post(N.region, 'set?option=' + encodeURIComponent(reg.value))
        .then(function () { return post(N.group, 'set', g); })
        .then(function () { editing.sch = false; toast('Графік збережено'); }, noAnswer);
    };

    var thr = $('#i-thr');
    thr.oninput = function () { editing.thr = true; $('#o-thr').textContent = (+thr.value).toFixed(2) + ' В'; };
    thr.onchange = function () { post(N.thr, 'set', thr.value).then(function () { editing.thr = false; toast('Чутливість збережено'); }, noAnswer); };
    $('#d-sens').addEventListener('toggle', schedule);
    $('#b-hakey').onclick = function () {
      var inp = $('#i-hakey'), v = inp.value;
      if (!v) return;
      function done() { toast('Ключ скопійовано'); }
      function fallback() { inp.focus(); inp.select(); try { document.execCommand('copy'); done(); } catch (e) { toast('Виділіть ключ і скопіюйте вручну'); } }
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(v).then(done, fallback); else fallback();
    };

    var hrs = ''; for (var hh = 0; hh < 24; hh++) hrs += '<option value="' + hh + '">' + (hh < 10 ? '0' : '') + hh + ':00</option>';
    $('#i-qfrom').innerHTML = hrs; $('#i-qto').innerHTML = hrs;
    $('#i-kb').onchange = function () {
      var on = this.checked;
      post(N.kb, on ? 'turn_on' : 'turn_off').then(function () { toast(on ? 'Кнопки увімкнено' : 'Кнопки прибрано'); }, noAnswer);
    };
    $('#i-rem').onchange = function () {
      var on = this.checked;
      post(N.rem, on ? 'turn_on' : 'turn_off').then(function () { toast(on ? 'Попереджатиму за 30 хвилин' : 'Попередження вимкнено'); }, noAnswer);
    };
    $('#i-chg').onchange = function () {
      var on = this.checked;
      post(N.chg, on ? 'turn_on' : 'turn_off').then(function () { toast(on ? 'Повідомлятиму про зміни графіка' : 'Повідомлення про зміни вимкнено'); }, noAnswer);
    };
    $('#i-quiet').onchange = function () {
      var on = this.checked;
      post(N.quiet, on ? 'turn_on' : 'turn_off').then(function () { toast(on ? 'Вночі повідомлення будуть без звуку' : 'Повідомлення завжди зі звуком'); }, noAnswer);
    };
    $('#i-qfrom').onchange = function () { post(N.qfrom, 'set', this.value).then(function () { toast('Тихі години збережено'); }, noAnswer); };
    $('#i-qto').onchange = function () { post(N.qto, 'set', this.value).then(function () { toast('Тихі години збережено'); }, noAnswer); };

    $('#i-upd').onchange = function () {
      var on = this.checked;
      post(N.updOn, on ? 'turn_on' : 'turn_off').then(function () { toast(on ? 'Перевірку оновлень увімкнено' : 'Перевірку оновлень вимкнено'); }, noAnswer);
    };

    $('#i-fw').onchange = function () { var f = this.files[0]; $('#fw-name').textContent = f ? f.name : 'Файл не обрано'; $('#b-fw').disabled = !f || noPower; };
    $('#f-ota').onsubmit = function (e) {
      e.preventDefault();
      var f = e.target, file = f.update.files[0], btn = $('#b-fw');
      if (!file || noPower) return;
      fwBusy = true; btn.disabled = true; btn.textContent = 'Оновлюю…';
      toast('Завантажую прошивку. Не вимикайте датчик.');
      fetch('/update', { method: 'POST', body: new FormData(f) }).then(function (r) {
        if (!r.ok) throw new Error(r.status);
        toast('Прошивку оновлено. Датчик перезапускається…');
        setTimeout(function () { location.reload(); }, 20000);
      }).catch(function () {
        fwBusy = false; btn.disabled = false; btn.textContent = 'Оновити';
        toast('Не вдалося оновити. Перевірте файл і спробуйте ще раз.');
      });
    };

    $('#b-restart').onclick = function () {
      if (confirm('Перезапустити датчик? Він знову буде на зв\'язку за пів хвилини.')) post(N.restart, 'press').then(function () { toast('Перезапускаю…'); }, noAnswer);
    };
    // скидання: окремий блок і кнопка, що оживає через 3 с, щоб не стерти все випадковим дотиком
    var resetT;
    $('#a-reset').onclick = function () {
      var z = $('#reset-zone'), b = $('#b-reset');
      z.hidden = false; b.disabled = true; clearTimeout(resetT);
      resetT = setTimeout(function () { b.disabled = false; }, 3000);
    };
    $('#b-reset-no').onclick = function () { clearTimeout(resetT); $('#reset-zone').hidden = true; };
    $('#b-reset').onclick = function () {
      this.disabled = true;
      post(N.reset, 'press').then(resetDone, function () { $('#b-reset').disabled = false; noAnswer(); });
    };
  }
  function openSec(sel) { var d = $(sel); d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'center' }); }

  // після скидання датчик іде з домашньої мережі: лишаємо на сторінці постійну інструкцію
  var gone = false;
  function resetDone() {
    gone = true;
    document.body.classList.remove('dark');
    $('.wrap').innerHTML = '<div class="card pad" style="margin-top:24px"><h1 class="place" style="margin-bottom:12px">Налаштування скинуто</h1>' +
      '<p style="margin:0 0 10px">Що далі:</p><ol style="margin:0;padding-left:22px">' +
      '<li>На телефоні відкрийте налаштування Wi-Fi і підключіться до мережі «Svitlo-Setup».</li>' +
      '<li>Оберіть свою домашню мережу і введіть її пароль.</li>' +
      '<li>Знову відкрийте сторінку датчика.</li></ol></div>';
  }
  function grpVis() {
    var r = $('#i-region'), off = r.value === 'Вимкнено' || !r.value, h = $('#grp-hint');
    $('#grp-row').hidden = off; h.hidden = off;
    // місто обрано, але ще не збережено: інакше вибір тихо загубиться
    $('#grp-unsaved').hidden = off || (r.value === str(N.region) && $('#i-group').value.trim() === str(N.group));
    var site = r.value.indexOf('Київська') === 0 ? 'https://www.dtek-krem.com.ua/ua/shutdowns' : r.value.indexOf('Київ') === 0 ? 'https://www.dtek-kem.com.ua/ua/shutdowns' : r.value.indexOf('ДнЕМ') > 0 ? 'https://www.dtek-dnem.com.ua/ua/shutdowns' : '';
    if (r.value.indexOf('Запоріжжя') === 0) { setHTML(h, 'Де взяти номер черги: на <a class="lnk" href="https://www.zoe.com.ua/outage/" target="_blank" rel="noopener">сайті Запоріжжяобленерго</a> натисніть «Дізнатися свою чергу» і введіть адресу. Номер виглядає як 3.2.'); return; }
    setHTML(h, site
      ? 'Де взяти номер черги: відкрийте <a class="lnk" href="' + site + '" target="_blank" rel="noopener">сайт ДТЕК</a>, введіть свою вулицю і будинок. Під адресою буде напис «Черга» з номером, наприклад 12.1.'
      : 'Номер черги шукайте за своєю адресою на сайті вашого постачальника електроенергії.');
  }

  // ---------- графік ----------
  function parseSched() {
    var raw = str(N.sched);
    if (!raw || raw === 'err') return null;
    var p = raw.split('|'), days = [];
    for (var i = 0; i < 2; i++) days.push({
      date: +p[i * 3], status: p[i * 3 + 1] || '',
      slots: (p[i * 3 + 2] || '').split(',').filter(Boolean).map(function (x) { return x.split('-').map(Number); })
    });
    var now = new Date(), today = ymd(now), tom = ymd(new Date(now.getTime() + 86400000));
    return {
      today: days.filter(function (d) { return d.date === today; })[0],
      tomorrow: days.filter(function (d) { return d.date === tom; })[0],
      cur: now.getHours() * 60 + now.getMinutes()
    };
  }
  function slotsText(sl) { return sl.map(function (x) { return hm(x[0]) + '-' + hm(x[1]); }).join(', '); }
  function tomText(d) {
    if (!d) return '';
    if (d.slots.length) return 'Завтра без світла: ' + slotsText(d.slots);
    if (d.status === 'WaitingForSchedule') return 'Графіка на завтра ще немає';
    if (d.status === 'EmergencyShutdowns') return 'Завтра: екстрені відключення, графік не діє';
    return 'Завтра відключень за графіком немає';
  }
  function schedOn() { var r = str(N.region); return !!r && r !== 'Вимкнено' && !!str(N.group); }

  // підписи часу на межах відключень; коли тісно, розкладаємо в кілька рядків
  function ticks(slots) {
    var marks = [], rows = [];
    slots.forEach(function (x) { x.forEach(function (m) { if (m > 0 && m < 1440 && marks.indexOf(m) < 0) marks.push(m); }); });
    marks.sort(function (a, b) { return a - b; });
    var html = marks.map(function (m) {
      var x = m / 14.4, r = -1;
      for (var i = 0; i < rows.length; i++) if (x - rows[i] >= 14) { r = i; break; }
      if (r < 0) { r = rows.length; rows.push(x); } else rows[r] = x;
      var al = x < 7 ? '0' : x > 93 ? '-100%' : '-50%';
      return '<span class="pin" style="left:' + x + '%;height:' + (4 + r * 14) + 'px"></span>' +
        '<span class="mark" style="left:' + x + '%;top:' + (5 + r * 14) + 'px;transform:translateX(' + al + ')">' + hm(m) + '</span>';
    }).join('');
    return '<div class="ticks" aria-hidden="true" style="height:' + (marks.length ? 19 + (rows.length - 1) * 14 : 0) + 'px">' + html + '</div>';
  }

  function renderPlan() {
    var plan = $('#plan'), add = $('#addplan'), on = schedOn(), raw = str(N.sched);
    add.hidden = on || !S[N.region] || tgInfo().stage !== 'done';     // спершу Telegram, графік потім
    $('#addplan-rem').hidden = val(N.rem) !== true;
    $('#rem-row').hidden = !on;
    $('#chg-row').hidden = !on || val(N.chg) === undefined;
    plan.hidden = !on;
    if (!on) return;
    if (raw === 'err') { setHTML(plan, '<p class="next" style="margin:0">Не вдалося отримати графік. Перевірте номер черги та інтернет.</p>'); return; }
    var sc = parseSched();
    if (!sc) { setHTML(plan, '<p class="next" style="margin:0"><span class="pulse"></span>Завантажую графік…</p>'); return; }
    var t = sc.today, cur = sc.cur, next = '';
    if (!t) { setHTML(plan, '<p class="next" style="margin:0">Графіка на сьогодні ще немає.</p>'); return; }
    if (t.status === 'EmergencyShutdowns') {      // шкали немає: порожня виглядала б як день без відключень
      setHTML(plan, '<p class="next" style="margin:0"><b>Екстрені відключення</b>, графік зараз не діє. Світло можуть вимкнути будь-коли.</p>' +
        (tomText(sc.tomorrow) ? '<p class="tom">' + tomText(sc.tomorrow) + '</p>' : ''));
      return;
    } else {
      var inside = t.slots.filter(function (x) { return x[0] <= cur && cur < x[1]; })[0];
      var ahead = t.slots.filter(function (x) { return x[0] > cur; })[0];
      if (inside) next = 'За графіком зараз відключення <b>до ' + hm(inside[1]) + '</b>';
      else if (ahead) next = 'За графіком вимкнуть <b>о ' + hm(ahead[0]) + '</b>, через ' + dur((ahead[0] - cur) * 60) + ', до ' + hm(ahead[1]);
      else if (t.slots.length) next = 'За графіком сьогодні більше не вимикатимуть';
      else next = 'Сьогодні відключень за графіком немає';
    }
    var bar = t.slots.map(function (x) { return '<span class="off" style="left:' + (x[0] / 14.4) + '%;width:' + ((x[1] - x[0]) / 14.4) + '%"></span>'; }).join('') +
      '<span class="now" style="left:' + (cur / 14.4) + '%"></span>';
    var label = t.slots.length ? 'Сьогодні без світла: ' + slotsText(t.slots) : 'Сьогодні без відключень';
    setHTML(plan, '<p class="next">' + next + '</p>' +
      '<div class="bar" role="img" aria-label="' + esc(label) + '">' + bar + '</div>' +
      ticks(t.slots) +
      (tomText(sc.tomorrow) ? '<p class="tom">' + tomText(sc.tomorrow) + '</p>' : ''));
  }

  // ---------- головна картка ----------
  function renderStatus() {
    var base = num(N.base) || 0, v = num(N.volt), thr = num(N.thr);
    var known = S[N.volt] !== undefined;
    var armed = base > 0;
    var on = val(N.power) !== false;
    var since = num(N.since);
    var lamp = $('#lamp'), late = Date.now() - t0 > 30000;
    // датчик шле ping кожні 10 с: 25 с тиші або обрив означають, що стан на картці вже не свіжий
    var stale = (!online && offAt && Date.now() - offAt > 15000) || (lastEv && Date.now() - lastEv > 25000);
    noPower = armed && !on;
    document.body.classList.toggle('dark', armed && !on && !stale);
    lamp.classList.toggle('wait', !armed || !!stale);
    lamp.classList.toggle('fault', known && !armed && late && !stale);
    if (stale) {
      setText($('#state'), 'Немає зв\'язку');
      setText($('#sub'), 'Датчик не відповідає.' + (known && armed ? ' Останній відомий стан: ' + (on ? 'світло є.' : 'світла немає.') : ''));
    } else if (!known) {
      setText($('#state'), '…'); setText($('#sub'), 'Підключаюсь до датчика…');
    } else if (!armed) {
      setText($('#state'), late ? 'Не бачу живлення' : 'Готуюсь');
      setText($('#sub'), late
        ? 'Датчик не може виміряти напругу живлення. Спробуйте іншу зарядку або кабель. Якщо не допоможе, датчик несправний.'
        : 'Запам\'ятовую звичайну напругу живлення. Це кілька секунд.');
    } else {
      setText($('#state'), on ? 'Світло є' : 'Світла немає');
      var now = Date.now() / 1000;
      setText($('#sub'), since > 0 ? 'з ' + dayTime(since) + ' · ' + dur(now - since) : on ? 'Датчик стежить' : 'Датчик працює від вбудованого запасу енергії');
    }
    // сповіщення не підуть: кажемо про це на головній картці, а не лише в розділі налаштувань
    var ti = tgInfo(), tw = $('#tgwarn'), tws = stale || S[N.hasTok] === undefined || S[N.chat] === undefined ? '' : ti.stage !== 'done'
      ? 'Сповіщення в Telegram ще не налаштовані. <button class="lnk" type="button">Налаштувати</button>'
      : ti.bad ? 'Telegram не приймає повідомлення. <button class="lnk" type="button">Перевірити</button>' : '';
    tw.hidden = !tws; if (tws) setHTML(tw, tws);
    var place = str(N.place) || 'Дім';
    document.title = armed ? (on ? 'Світло є' : 'Світла немає') + ' · ' + place : 'Світло';
    favicon(!armed || on);
    setText($('#place'), place); setText($('#ex-place'), place); setText($('#v-place'), place);
    if (!editing.place) $('#i-place').value = place;

    var eng = S[N.build] !== undefined;          // інженерна збірка: показники датчика і чутливість
    $('#d-sens').hidden = !eng;
    if (!editing.thr && thr != null) { $('#i-thr').value = thr; $('#o-thr').textContent = thr.toFixed(2) + ' В'; }
    setHTML($('#v-sens'), !known ? '' : armed ? '<span class="dot"></span>стежить' : '<span class="dot ' + (late ? 'off' : 'warn') + '"></span>' + (late ? 'не бачить живлення' : 'готується'));
    setHTML($('#diag'),
      '<dt>Живлення зараз</dt><dd>' + (v == null ? 'немає' : v.toFixed(2) + ' В') + '</dd>' +
      '<dt>Звичайний рівень</dt><dd>' + (armed ? base.toFixed(2) + ' В' : 'немає') + '</dd>' +
      '<dt>Спрацює нижче</dt><dd>' + (armed && thr != null ? (base - thr).toFixed(2) + ' В' : 'немає') + '</dd>' +
      '<dt>Wi-Fi</dt><dd>' + esc(str(N.ssid)) + ' · ' + (num(N.rssi) == null ? '?' : num(N.rssi) + ' дБм') + '</dd>' +
      '<dt>Адреса сторінки</dt><dd>' + esc(str(N.ip)) + '</dd>' +
      '<dt>Чат Telegram</dt><dd>' + (esc(str(N.chat)) || 'немає') + '</dd>' +
      '<dt>Температура чипа</dt><dd>' + (num(N.chip) == null ? '?' : num(N.chip).toFixed(1) + ' °C') + '</dd>' +
      '<dt>Працює без перезапуску</dt><dd>' + (num(N.uptime) == null ? '?' : dur(num(N.uptime))) + '</dd>' +
      '<dt>Вільна пам\'ять</dt><dd>' + (num(N.heap) == null ? '?' : Math.round(num(N.heap) / 1024) + ' КБ') + '</dd>');
    if ($('#d-sens').open) drawChart(armed ? base - (thr || 0.2) : null);
  }

  function drawChart(th) {
    var svg = $('#chart'), r = svg.getBoundingClientRect();
    var W = Math.max(200, Math.round(r.width) || 300), H = Math.round(r.height) || 90, now = Date.now(), span = 600000;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    // шкала за даними (не менше 0.5 В), щоб звичайні коливання не тиснулись до верху
    var vis = trace.filter(function (p) { return now - p.t <= span; }), vs = vis.map(function (p) { return p.v; });
    if (th != null) vs.push(th);
    var lo = vs.length ? Math.min.apply(null, vs) - 0.1 : 3.2, hi = vs.length ? Math.max.apply(null, vs) + 0.1 : 5.5;
    if (hi - lo < 0.5) { var mid = (hi + lo) / 2; lo = mid - 0.25; hi = mid + 0.25; }
    var y = function (v) { return H - 4 - (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * (H - 8); };
    var pts = vis.map(function (p) {
      return (W - (now - p.t) / span * W).toFixed(1) + ',' + y(p.v).toFixed(1);
    });
    var html = '';
    if (th != null) html += '<line class="th" x1="0" x2="' + W + '" y1="' + y(th) + '" y2="' + y(th) + '"/><text x="' + (W - 4) + '" y="' + (y(th) + 13) + '" text-anchor="end">поріг ' + th.toFixed(2) + ' В</text>';
    if (pts.length > 1) html += '<polyline class="ln" points="' + pts.join(' ') + '"/>';
    svg.innerHTML = html;
  }

  // ---------- журнал ----------
  function renderJournal() {
    var raw = str(N.jrn);
    if (!raw) {
      setText($('#jrn-sum'), '');
      setHTML($('#jrn-body'), '<p class="hint" style="margin:8px 0 0">Відключень ще не було. Тут з\'явиться, коли зникало світло і на скільки.</p>');
      return;
    }
    var rows = raw.split(';').map(function (x) { return x.split(':').map(Number); });
    var d0 = new Date(); d0.setHours(0, 0, 0, 0); var s0 = d0.getTime() / 1000, sum = 0;
    rows.forEach(function (r) { var a = Math.max(r[0], s0), b = r[0] + r[1]; if (b > a) sum += b - a; });
    setHTML($('#jrn-sum'), 'сьогодні без світла <b>' + (sum ? dur(sum) : '0 хв') + '</b>');
    // останні 5, решта за кнопкою; дата один раз заголовком дня
    var shown = jrnAll ? rows : rows.slice(0, 5), lastDay = '', html = '';
    shown.forEach(function (r) {
      var d = new Date(r[0] * 1000), dd = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      var ago = Math.round((s0 * 1000 - dd) / 86400000);
      var day = ago <= 0 ? 'Сьогодні' : ago === 1 ? 'Учора' : p2(d.getDate()) + '.' + p2(d.getMonth() + 1);
      if (day !== lastDay) { html += '<li class="day">' + day + '</li>'; lastDay = day; }
      html += '<li><span>' + (r[1] < 60 ? 'о ' + hhmm(r[0]) : hhmm(r[0]) + ' до ' + hhmm(r[0] + r[1])) +
        '</span><b>' + (r[1] < 60 ? r[1] + ' с' : dur(r[1])) + '</b></li>';
    });
    setHTML($('#jrn-body'), '<ul class="jrn">' + html + '</ul>' + (rows.length > 5
      ? '<div class="more"><button class="lnk" type="button" id="a-jrn">' + (jrnAll ? 'Показати менше' : 'Показати всі (' + rows.length + ')') + '</button></div>' : ''));
    if ($('#a-jrn')) $('#a-jrn').onclick = function () { jrnAll = !jrnAll; renderJournal(); };
  }

  // ---------- Telegram ----------
  function tgInfo() {
    var tokenSet = val(N.hasTok) === true, chat = str(N.chat), tg = str(N.tg);
    return {
      tokenSet: tokenSet, chat: chat, tg: tg,
      stage: !tokenSet ? 'bot' : !chat ? 'chat' : 'done',
      bad: /не приймає|не знайдено|заблоковано|Не вдалося|помилкою/.test(tg)
    };
  }
  var lastStage = '', chatWaitFrom = 0;
  function renderSteps() {
    setText($('#wifi-meta'), (str(N.ssid) ? str(N.ssid) + ' · ' : '') + signal(num(N.rssi)));
    var ti = tgInfo(), tokenSet = ti.tokenSet, chat = ti.chat, stage = ti.stage, tg = ti.tg, bad = ti.bad;
    $('#s-bot').className = tokenSet ? 'done' : 'now';
    $('#s-chat').className = chat ? 'done' : tokenSet ? 'now' : '';
    $('#b-test').disabled = stage !== 'done';
    setHTML($('#tgstat'), stage !== 'done' ? 'Стане доступно, коли бот і чат будуть готові'
      : !tg ? '' : bad ? '<span class="err">' + esc(tg) + '</span>' : 'Останнє сповіщення: ' + esc(tg.charAt(0).toLowerCase() + tg.slice(1)));
    if (S[N.hasTok] !== undefined)
      setHTML($('#v-tg'), stage === 'done' ? (bad ? '<span class="dot off"></span>помилка' : '<span class="dot"></span>працює')
        : '<span class="dot warn"></span>' + (stage === 'bot' ? 'потрібен бот' : 'чекає на /start'));

    var key = stage + (editing.token ? 'e' : '');
    if (key !== lastStage) {
      lastStage = key;
      if (!tokenSet || editing.token) {
        $('#bot-body').innerHTML = `
          <div class="meta">Вставте токен, який дав @BotFather.${tokenSet ? ' <button class="lnk" type="button" id="a-token-no">Скасувати</button>' : ''}</div>
          <form class="row" id="f-token"><input type="text" class="mono" id="i-token" placeholder="123456789:AA…" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Токен бота"><button type="submit">Зберегти</button></form>
          <details class="help"${tokenSet ? '' : ' open'}><summary>Де взяти токен</summary><ol>
            <li>У Telegram відкрийте <a class="lnk" href="https://t.me/BotFather" target="_blank" rel="noopener">@BotFather</a>.</li>
            <li>Надішліть <b>/newbot</b>, придумайте боту назву та ім'я, що закінчується на «bot».</li>
            <li>Скопіюйте токен із його відповіді, він схожий на <span style="font-family:var(--mono)">123456789:AAH…</span></li>
          </ol></details>`;
        $('#f-token').onsubmit = function (e) {
          e.preventDefault(); var v = $('#i-token').value.trim();
          if (!/^\d{6,}:[\w-]{30,}$/.test(v)) { toast('Це не схоже на токен. Скопіюйте його повністю з @BotFather.'); return; }
          post(N.token, 'set', v).then(function () { editing.token = false; toast('Токен збережено'); schedule(); }, noAnswer);
        };
        if ($('#a-token-no')) $('#a-token-no').onclick = function () { editing.token = false; renderSteps(); };
      } else {
        $('#bot-body').innerHTML = '<div class="meta">Токен збережено. <button class="lnk" type="button" id="a-token">Змінити</button></div>';
        $('#a-token').onclick = function () { editing.token = true; renderSteps(); };
      }
      if (!tokenSet) {
        $('#chat-body').innerHTML = '<div class="meta">Спершу збережіть токен бота.</div>';
      } else if (!chat) {
        $('#chat-body').innerHTML = '<div class="meta">Відкрийте свого бота в Telegram і надішліть йому <b>/start</b>. Датчик сам знайде ваш чат. Щоб сповіщення бачила вся сім\'я, додайте бота в групу й напишіть <b>/start</b> там.</div><div class="meta" id="chat-wait" style="margin-top:8px"></div>';
      } else {
        $('#chat-body').innerHTML = '<div class="meta">Чат прив\'язано, сповіщення йдуть туди. <button class="lnk" type="button" id="a-chat">Змінити</button></div>' +
          '<details class="help"><summary>Сповіщення для всієї сім\'ї</summary><ol>' +
          '<li>Створіть у Telegram групу, додайте туди рідних і свого бота.</li>' +
          '<li>Тут натисніть «Змінити» біля чату.</li>' +
          '<li>Напишіть у групі <b>/start</b>. Далі всі сповіщення йтимуть у групу.</li>' +
          '</ol></details>';
        $('#a-chat').onclick = function () {
          if (confirm('Відв\'язати цей чат? Потім надішліть /start боту з потрібного чату або групи.')) post(N.chat, 'set', '').then(schedule, noAnswer);
        };
      }
    }
    var w = $('#chat-wait');
    if (stage !== 'chat') chatWaitFrom = 0; else if (!chatWaitFrom) chatWaitFrom = Date.now();
    if (w) setHTML(w, bad ? '<span class="err">' + esc(tg) + '</span>' : '<span class="pulse"></span>Чекаю на ваше повідомлення…' +
      (Date.now() - chatWaitFrom > 120000 ? '<br>Не приходить? Перевірте, що пишете саме тому боту, токен якого вставили вище.' : ''));

    // розкрити потрібне один раз, коли стало відомо, що налаштовано
    if (!opened && S[N.hasTok] !== undefined && S[N.chat] !== undefined) {
      opened = true;
      $('#d-tg').open = stage !== 'done';
    }
  }

  var installing = 0, instFrom = '', checking = 0, relUrl = '', relAsked = false;
  // чи версія a новіша за b (порівнюємо числа через крапку)
  function newerVer(a, b) {
    var x = String(a || '').split('.'), y = String(b || '').split('.');
    for (var i = 0; i < Math.max(x.length, y.length); i++) {
      var p = parseInt(x[i], 10) || 0, q = parseInt(y[i], 10) || 0;
      if (p !== q) return p > q;
    }
    return false;
  }

  function renderUpdate() {
    var ver = str(N.ver), u = S[N.upd] || {}, on = val(N.updOn);
    var st = String(u.state || ''), latest = String(u.value || '');
    var newer = newerVer(latest, ver);
    var avail = on !== false && st === 'UPDATE AVAILABLE' && latest && newer;
    if (installing && ver && ver !== instFrom) installing = 0;      // версія змінилась: оновлення завершено
    var busy = st === 'INSTALLING' || Date.now() - installing < 180000;
    setText($('#v-fw'), busy ? 'оновлюється…' : avail ? 'є версія ' + latest : ver ? 'версія ' + ver + (S[N.build] !== undefined ? ' · інженерна' : '') : '');
    var cb = $('#i-upd'); if (on !== undefined && document.activeElement !== cb) cb.checked = on === true;
    var body = $('#upd-body');
    var isChecking = Date.now() - checking < 8000;
    // без світла датчик живе від запасу енергії: якщо він скінчиться посеред запису, прошивка може не встати
    $('#upd-nopower').hidden = !noPower || busy;
    $('#b-fw').disabled = fwBusy || noPower || !$('#i-fw').files.length;
    if ($('#b-upd')) $('#b-upd').disabled = noPower;
    var key = (busy ? 'b' : avail ? 'a' + latest : 'n') + ver + (isChecking ? 'c' : '') + (noPower ? 'x' : '');
    if (body.__k === key) return;
    body.__k = key;
    if (busy) {
      body.innerHTML = '<p class="hint" style="margin:0"><b>Встановлюю оновлення.</b> Не вимикайте датчик, за хвилину він перезапуститься сам.</p>';
    } else if (avail) {
      body.innerHTML = '<p class="hint">Вийшла нова версія <b>' + esc(latest) + '</b>. У вас ' + esc(ver || '?') + '.' +
        (relUrl ? ' <a href="' + esc(relUrl) + '" class="lnk" target="_blank" rel="noopener">Що змінилось</a>' : '') +
        ' <button class="lnk" type="button" id="a-updnow"' + (isChecking ? ' disabled' : '') + '>' + (isChecking ? 'Перевіряю…' : 'Перевірити ще раз') + '</button></p>' +
        '<div class="row" style="margin-top:0"><button type="button" id="b-upd"' + (noPower ? ' disabled' : '') + '>Оновити до ' + esc(latest) + '</button></div>';
      $('#b-upd').onclick = function () {
        post(N.upd, 'install').then(function () {
          installing = Date.now(); instFrom = ver; toast('Оновлення почалось. Не вимикайте датчик.'); schedule();
          setTimeout(function () { location.reload(); }, 75000);
        }, noAnswer);
      };
    } else {
      body.innerHTML = '<p class="hint" style="margin:0">У вас версія <b>' + esc(ver || '?') + '</b>' + (st === 'NO UPDATE' || (latest && !newer) ? ', вона найновіша.' : '.') +
        ' <button class="lnk" type="button" id="a-updnow"' + (isChecking ? ' disabled' : '') + '>' + (isChecking ? 'Перевіряю…' : 'Перевірити зараз') + '</button></p>';
    }
    var now = $('#a-updnow');
    if (now) now.onclick = function () {
      post(N.updNow, 'press').then(function () { checking = Date.now(); schedule(); setTimeout(schedule, 8200); }, noAnswer);
    };
  }

  function renderQuiet() {
    var on = val(N.quiet), a = num(N.qfrom), b = num(N.qto), act = document.activeElement;
    var cb = $('#i-quiet'); if (on !== undefined && act !== cb) cb.checked = on === true;
    var f = $('#i-qfrom'), t = $('#i-qto');
    if (a != null && act !== f) f.value = String(Math.round(a));
    if (b != null && act !== t) t.value = String(Math.round(b));
    $('#quiet-row').hidden = $('#quiet-hint').hidden = !cb.checked;
    var rm = val(N.rem), rc = $('#i-rem'); if (rm !== undefined && act !== rc) rc.checked = rm === true;
    var cg = val(N.chg), cc = $('#i-chg'); if (cg !== undefined && act !== cc) cc.checked = cg === true;
    var kb = val(N.kb), kc = $('#i-kb'); if (kb !== undefined && act !== kc) kc.checked = kb === true;
  }

  function renderPass() {
    var set = val(N.hasPass) === true, known = val(N.hasPass) !== undefined;
    setText($('#v-pass'), !known ? '' : set ? 'задано' : 'немає');
    var key = (set ? 's' : 'n') + (editing.pass ? 'e' : '');
    var body = $('#pass-body');
    if (body.__k === key) return;
    body.__k = key;
    if (set && !editing.pass) {
      body.innerHTML = '<p class="hint">Сторінку захищено. Щоб відкрити її, браузер питає логін <b>admin</b> і ваш пароль.</p>' +
        '<div class="meta"><button class="lnk" type="button" id="a-pass">Змінити пароль</button> · <button class="lnk" type="button" id="a-nopass">Прибрати пароль</button></div>';
      $('#a-pass').onclick = function () { editing.pass = true; renderPass(); };
      $('#a-nopass').onclick = function () {
        if (!confirm('Прибрати пароль? Сторінку зможе відкрити будь-хто у вашому Wi-Fi.')) return;
        post(N.pass, 'set', '').then(function () { toast('Пароль прибрано'); setTimeout(function () { location.reload(); }, 900); }, noAnswer);
      };
      return;
    }
    body.innerHTML = '<p class="hint">' + (set ? 'Введіть новий пароль.' : 'Зараз сторінку відкриє будь-хто, хто підключений до вашого Wi-Fi. З паролем налаштування зможете змінювати лише ви.') +
      ' Лише латинські літери, цифри й знаки, без пробілів, щонайменше 6 символів.</p>' +
      '<form id="f-pass">' +
      '<div class="row" style="margin-top:0"><input type="password" class="mono" id="i-pass" maxlength="32" placeholder="Новий пароль" autocomplete="new-password" autocapitalize="off" spellcheck="false" aria-label="Новий пароль"></div>' +
      '<div class="row"><input type="password" class="mono" id="i-pass2" maxlength="32" placeholder="Повторіть пароль" autocomplete="new-password" autocapitalize="off" spellcheck="false" aria-label="Повторіть пароль"></div>' +
      '<label class="chk small"><input type="checkbox" id="i-passshow"><span>Показати пароль</span></label>' +
      '<p class="hint" id="pass-msg" style="margin:4px 0 0"></p>' +
      '<div class="row"><button type="submit" id="b-pass" disabled>Зберегти</button>' + (set ? '<button class="ghost" type="button" id="a-pass-no">Скасувати</button>' : '') + '</div></form>' +
      '<p class="hint" style="margin:10px 0 0">Після збереження браузер попросить увійти: логін <b>admin</b>, пароль той, що ви задали. Якщо забудете пароль, натисніть скріпкою кнопку в отворі корпусу і тримайте 10 секунд. Датчик скине всі налаштування.</p>';
    function passCheck() {
      var a = $('#i-pass').value, b = $('#i-pass2').value, m = '';
      if (a && !/^[\x21-\x7e]+$/.test(a)) m = 'Лише латинські літери, цифри й знаки, без пробілів. Перевірте розкладку.';
      else if (a && a.length < 6) m = 'Щонайменше 6 символів, зараз ' + a.length + '.';
      else if (a && b && a !== b) m = 'Паролі не збігаються.';
      setHTML($('#pass-msg'), m ? '<span class="err">' + m + '</span>' : '');
      $('#b-pass').disabled = !!m || !a || a !== b;
      return !$('#b-pass').disabled;
    }
    $('#i-pass').oninput = $('#i-pass2').oninput = passCheck;
    $('#i-passshow').onchange = function () { var t = this.checked ? 'text' : 'password'; $('#i-pass').type = t; $('#i-pass2').type = t; };
    if ($('#a-pass-no')) $('#a-pass-no').onclick = function () { editing.pass = false; renderPass(); };
    $('#f-pass').onsubmit = function (e) {
      e.preventDefault(); if (!passCheck()) return;
      post(N.pass, 'set', $('#i-pass').value).then(function () { editing.pass = false; toast('Пароль збережено'); setTimeout(function () { location.reload(); }, 900); }, noAnswer);
    };
  }

  function renderHa() {
    var k = val(N.hakey), inp = $('#i-hakey');
    if (typeof k !== 'string') k = '';
    if (inp.value !== k) inp.value = k;
    $('#b-hakey').disabled = !k;
    setText($('#v-ha'), k ? 'ключ готовий' : 'ключ готується');
  }

  function renderSchedForm() {
    var sel = S[N.region], reg = $('#i-region');
    if (sel && sel.option && !reg.options.length) {
      sel.option.forEach(function (o) { var e = document.createElement('option'); e.value = o; e.textContent = o; reg.appendChild(e); });
    }
    if (!editing.sch && sel) {
      reg.value = sel.value || 'Вимкнено';
      $('#i-group').value = str(N.group);
      grpVis();
    }
    if (!sel) return;
    var short = String(sel.value || '').split(' · ')[0];
    setHTML($('#v-sch'), schedOn()
      ? (str(N.sched) === 'err' ? '<span class="dot off"></span>' : '') + esc(short) + ' · черга ' + esc(str(N.group))
      : 'вимкнено');
  }

  function render() {
    if (gone) return;
    renderStatus(); renderPlan(); renderJournal(); renderSteps(); renderSchedForm(); renderPass(); renderHa(); renderUpdate(); renderQuiet();
    var quiet = lastEv && Date.now() - lastEv > 25000;
    // з'єднання могло зависнути без обриву: відкриваємо нове, поки датчик не відповість
    if (quiet && Date.now() - reconAt > 15000) { reconAt = Date.now(); try { es.close(); } catch (x) {} connect(); }
    $('#dot').className = 'dot' + (online && !quiet ? '' : ' off');
    setText($('#linktxt'), online && !quiet ? 'на зв\'язку' : 'немає зв\'язку з датчиком');
  }

  // ---------- дані ----------
  var es = null, reconAt = 0;
  function connect() {
    es = new EventSource('/events');
    es.addEventListener('state', function (e) {
      var d; try { d = JSON.parse(e.data); } catch (x) { return; }
      S[d.id] = d;
      if (d.id === N.upd) {
        if (d.release_url) relUrl = d.release_url;
        else if (d.state === 'UPDATE AVAILABLE' && !relUrl && !relAsked) {   // у коротких подіях посилання на реліз немає
          relAsked = true;
          fetch('/update/' + encodeURIComponent(N.upd.slice(7)) + '?detail=all').then(function (r) { return r.json(); })
            .then(function (j) { if (j.release_url) { relUrl = j.release_url; $('#upd-body').__k = ''; schedule(); } }, function () { relAsked = false; });
        }
      }
      if (d.id === N.volt && typeof d.value === 'number') {
        trace.push({ t: Date.now(), v: d.value });
        if (trace.length > 900) trace.shift();
      }
      online = true; offAt = 0; lastEv = Date.now(); schedule();
    });
    es.addEventListener('ping', function () { online = true; offAt = 0; lastEv = Date.now(); schedule(); });
    es.onerror = function () { online = false; if (!offAt) offAt = Date.now(); schedule(); setTimeout(schedule, 16000); };
  }
  var pending = false;
  function schedule() { if (!pending) { pending = true; requestAnimationFrame(function () { pending = false; render(); }); } }

  // ---------- журнал для розробника (інженерна збірка) ----------
  // Лише показники й журнали. Токен, чат, пароль, назва мережі, адреса і назва місця сюди не потрапляють.
  function logText() {
    var L = [], add = function (k, v) { L.push(k + ': ' + (v == null || v === '' ? '-' : v)); };
    var now = new Date(), pad = function (n) { return (n < 10 ? '0' : '') + n; };
    L.push('SVITLO LOG');
    add('created', now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + ' ' + pad(now.getHours()) + ':' + pad(now.getMinutes()) + ':' + pad(now.getSeconds()));
    add('version', str(N.ver)); add('build', str(N.build));
    add('voltage_v', num(N.volt)); add('baseline_v', num(N.base)); add('threshold_v', num(N.thr));
    add('rssi_dbm', num(N.rssi)); add('uptime_s', num(N.uptime)); add('chip_c', num(N.chip)); add('free_ram', num(N.heap));
    add('reset_reason', str(N.rst)); add('sleep_cycles', num(N.naps)); add('state_since_unix', num(N.since));
    add('telegram', str(N.tg)); add('last_outage', str(N.last)); add('schedule_region', str(N.region)); add('schedule_group', str(N.group));
    L.push('', '[events: time | event | volts | wifi dBm | chip C | uptime s]');
    var EV = { B: 'start', L: 'POWER LOST', R: 'POWER BACK', A: 'watching', W: 'wifi up', D: 'wifi down', S: 'sleep', U: 'woke after sleeps', T: 'hourly', Q: 'tg lost: sending', M: 'tg lost: SENT', H: 'tg lost: HTTP error', F: 'tg lost: NO ANSWER', h: 'tg lost: error code' };
    var RR = { 1: 'power on', 3: 'restart', 4: 'crash', 5: 'watchdog', 6: 'watchdog', 7: 'watchdog', 8: 'sleep', 9: 'brownout', 11: 'usb' };
    var ev = (str(N.ev1) + str(N.ev2) + str(N.ev3)).split(';').filter(Boolean);
    ev.forEach(function (x) {
      var f = x.split(','), t = +f[0], d = new Date(t * 1000);
      var when = t ? d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) : 'time unknown      ';
      var name = EV[f[1]] || f[1];
      if (f[1] === 'B') name += ' (' + (RR[f[6]] || 'reason ' + f[6]) + ')';
      if (f[1] === 'U') name += ' (' + f[6] + ')';
      if (f[1] === 'h') name += ' ' + (+f[6] === 255 ? '?' : 300 + +f[6]);
      if ('QMHF'.indexOf(f[1]) >= 0) name += ' (' + (+f[6] === 255 ? '? s' : f[6] + ' s after outage') + ')';
      L.push(when + ' | ' + name + ' | ' + (+f[2] ? (f[2] / 1000).toFixed(2) : '-') + ' | ' + (+f[3] ? f[3] : '-') + ' | ' + (+f[4] ? f[4] : '-') + ' | ' + f[5]);
    });
    if (!ev.length) L.push('-');
    L.push('', '[outage journal]', str(N.jrn) || '-');
    L.push('', '[discharge log: seconds since outage, millivolts, awake x10 ms]');
    var d = (str(N.dl1) + str(N.dl2) + str(N.dl3)).split(';').filter(Boolean);
    L.push(d.length ? d.join('\n') : '-');
    L.push('', '[voltage trace from this page: seconds ago, volts]');
    var t0 = Date.now(), step = Math.max(1, Math.ceil(trace.length / 300));
    for (var i = 0; i < trace.length; i += step) L.push(Math.round((t0 - trace[i].t) / 1000) + ',' + trace[i].v.toFixed(3));
    if (!trace.length) L.push('-');
    return L.join('\r\n') + '\r\n';
  }
  function logName() {
    var n = new Date(), pad = function (x) { return (x < 10 ? '0' : '') + x; };
    return 'svitlo-log-' + n.getFullYear() + pad(n.getMonth() + 1) + pad(n.getDate()) + '-' + pad(n.getHours()) + pad(n.getMinutes()) + '.txt';
  }
  function logFile() { try { return new File([logText()], logName(), { type: "text/plain" }); } catch (e) { return null; } }
  function logInit() {
    $('#b-log').onclick = function () {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([logText()], { type: "text/plain" })); a.download = logName();
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
    };
    var f = logFile();
    if (f && navigator.canShare && navigator.canShare({ files: [f] })) {
      $('#b-logs').hidden = false;
      $('#b-logs').onclick = function () { navigator.share({ files: [logFile()], title: logName() }).catch(function () {}); };
    }
  }

  function start() { build(); render(); logInit(); connect(); setInterval(schedule, 5000); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
