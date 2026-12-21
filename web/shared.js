/* Shared by the host page and the player page: role texts and the connection to the game server. */
(function () {
  'use strict';

  window.CAFE_ROLES = {
    manager:    { name: 'Business Manager',          short: 'Manager',    icon: 'i-manager',   desc: 'Evaluates overall benefits, risks and makes the final decision.' },
    finance:    { name: 'Finance Representative',    short: 'Finance',    icon: 'i-finance',   desc: 'Evaluates transaction fees, additional sales and profitability.' },
    marketing:  { name: 'Marketing Representative',  short: 'Marketing',  icon: 'i-marketing', desc: 'Evaluates customer demand and potential customer growth.' },
    operations: { name: 'Operations Representative', short: 'Operations', icon: 'i-ops',       desc: 'Evaluates payment experience, transaction management and operational efficiency.' }
  };

  window.CAFE_OPTIONS = {
    A: { title: 'Reject',      desc: 'Continue accepting cash and bank QR transfers without adding MoMo.' },
    B: { title: 'Accept',      desc: 'Add MoMo as an official payment method.' },
    C: { title: 'Run a pilot', desc: 'Try MoMo as a pilot. It works like accepting, at an extra VND 5,000 a week.' }
  };

  // What changes at the start of rounds 2 to 4. Each round is one week at the café.
  // One line per week for the pitch recap: what happened that week.
  window.CAFE_STORY = ['MoMo\u2019s offer at a 1% fee. Demand unknown.', 'Market card dealt. MoMo is faster at rush hour.', 'The fee rose to 2% after teams decided.', 'Bank QR is instant too. The fee stays 2%.'];
  window.CAFE_NEWS = {
    r2: { flash: 'MARKET UPDATE!', short: 'rush hour and market card', host: 'Morning rush: with bank QR, staff check each transfer before handing over the drink. MoMo confirms every payment instantly, so the queue moves faster.', phone: 'Rush hour: MoMo payments confirm instantly, so the morning queue moves faster than with bank QR.' },
    r3: { flash: 'FEE UPDATE', short: 'fee rises to 2%', host: 'Update from MoMo: the 1% fee was a launch rate. From this week the fee is 2% on every order paid through MoMo.', phone: 'The 1% fee was a launch rate. From this week MoMo charges 2% on every MoMo order.' },
    r4: { flash: 'BANK QR CATCHES UP', short: 'bank QR is instant too', host: 'A bank now gives cafés a free QR stand that confirms payments instantly. MoMo no longer has a rush-hour advantage.', phone: 'A bank now gives cafés a free QR stand that confirms payments instantly. MoMo\u2019s rush-hour edge is gone.' }
  };

  // Case data shown in the briefing and during the rounds. No break-even or profit answers here.
  window.CAFE_FIGURES = {
    today: [['Existing daily orders', '100'], ['Average order value', 'VND 50,000'], ['Profit per order before MoMo fees', 'VND 20,000'], ['Existing daily revenue', 'VND 5,000,000'], ['Existing daily profit', 'VND 2,000,000']],
    momo:  [['Existing orders switching to MoMo', '40 per day'], ['Potential additional orders', '0–5 per day'], ['MoMo transaction fee', '1%']],
    assume: ['One order is equivalent to one cup of coffee.', 'All additional orders are paid through MoMo.', 'Existing demand remains unchanged.', 'There are no additional implementation costs in this simplified model.', 'The figures are hypothetical and are used for educational purposes only.']
  };

  // Round 2 market cards.
  window.CAFE_SCEN = {
    low:  { name: 'Low Demand',      bars: 1, range: '+1', extra: '+1 order a day', min: 1, max: 1, desc: 'Most interested customers are existing customers who would simply switch their payment method.' },
    mod:  { name: 'Moderate Demand', bars: 2, range: '+2', extra: '+2 orders a day', min: 2, max: 2, desc: 'Some students indicate that accepting MoMo could encourage them to make additional purchases.' },
    high: { name: 'High Demand',     bars: 3, range: '+4', extra: '+4 orders a day', min: 4, max: 4, desc: 'Customer research indicates strong potential for additional purchases if the café accepts MoMo.' }
  };

  // Round 3 Business Decision Sheet: [key, label, role that writes it]
  window.CAFE_FIELDS = [
    ['reason',  'Main reason for the decision',    'manager'],
    ['impact',  'Expected financial impact',       'finance'],
    ['benefit', 'Key business benefit',            'marketing'],
    ['risk',    'Biggest risk',                    'manager'],
    ['metric',  'One performance metric to track', 'operations']
  ];

  // Round 4 one-minute pitch: [seconds, what to say]
  window.CAFE_PITCH = [[10, 'Announce your final decision.'], [20, 'Explain your reasoning using the available data.'], [15, 'Explain potential benefits and risks.'], [15, 'Identify one metric to track.']];

  // Debrief finance model. x = additional orders per day.
  window.cafeCalc = function (x) {
    var fee = 50000 * 0.01, momo = 40 + x, fees = momo * fee, gross = x * 20000, net = gross - fees;
    return { x: x, fee: fee, orders: 100 + x, momo: momo, fees: fees, rev: x * 50000, gross: gross, net: net, total: 2000000 + net, pct: net / 2000000 * 100 };
  };
  window.cafeFmt = {
    n: function (v) { return Math.abs(Math.round(v)).toLocaleString('en-US'); },
    vnd: function (v) { return 'VND ' + window.cafeFmt.n(v); },
    signed: function (v) { return (v > 0 ? '+' : v < 0 ? '\u2212' : '') + window.cafeFmt.n(v) + ' VND'; }
  };

  // Countdown helpers. The server sends its own clock with every update so all screens agree.
  var clockOffset = 0;
  window.CafeClock = {
    sync: function (serverNow) { if (typeof serverNow === 'number') clockOffset = serverNow - Date.now(); },
    left: function (t) { if (!t) return 0; return t.running ? Math.max(0, t.endsAt - (Date.now() + clockOffset)) : t.left; },
    text: function (ms) { var s = Math.max(0, Math.ceil(ms / 1000)); return (s < 600 ? '0' : '') + Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + (s % 60); }
  };

  window.cafeEsc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  function base() {
    var c = ((window.CAFE_CONFIG && window.CAFE_CONFIG.SERVER_URL) || '').trim().replace(/\/+$/, '');
    if (c && !/^(https?|wss?):\/\//i.test(c)) c = 'https://' + c;
    return c || location.origin;
  }
  function wsUrl() { return base().replace(/^http/i, 'ws') + '/ws'; }

  window.CafeNet = {
    configured: function () { return !!((window.CAFE_CONFIG && window.CAFE_CONFIG.SERVER_URL) || '').trim(); },
    serverLabel: function () { return base().replace(/^(https?|wss?):\/\//i, ''); },

    // h = { onOpen(), onMessage(msg), onStatus(status, tries) }   status: connecting | open | retrying
    connect: function (h) {
      var ws = null, stopped = false, tries = 0, pingT = 0, retryT = 0;

      function open() {
        clearTimeout(retryT);
        if (stopped) return;
        h.onStatus && h.onStatus(tries ? 'retrying' : 'connecting', tries);
        try { ws = new WebSocket(wsUrl()); } catch (e) { return retry(); }
        var mine = ws;
        mine.onopen = function () {
          if (mine !== ws) return;
          tries = 0;
          h.onStatus && h.onStatus('open', 0);
          h.onOpen && h.onOpen();
          clearInterval(pingT);
          // A small message every 25 seconds keeps the connection (and a free Render server) awake.
          pingT = setInterval(function () { send({ type: 'ping' }); }, 25000);
        };
        mine.onmessage = function (e) {
          var m; try { m = JSON.parse(e.data); } catch (err) { return; }
          if (m && m.type !== 'pong') h.onMessage(m);
        };
        mine.onclose = function () {
          if (mine !== ws) return;
          clearInterval(pingT);
          if (!stopped) retry();
        };
        mine.onerror = function () {};
      }
      function retry() {
        tries++;
        h.onStatus && h.onStatus('retrying', tries);
        clearTimeout(retryT);
        retryT = setTimeout(open, Math.min(6000, 400 * Math.pow(1.6, tries)));
      }
      function send(o) {
        if (ws && ws.readyState === 1) { ws.send(JSON.stringify(o)); return true; }
        return false;
      }
      // Phones close the connection when the screen locks. Reconnect as soon as the page is visible again.
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden && !stopped && (!ws || ws.readyState > 1)) { tries = 0; open(); }
      });
      window.addEventListener('online', function () {
        if (!stopped && (!ws || ws.readyState > 1)) { tries = 0; open(); }
      });
      open();
      return {
        send: send,
        isOpen: function () { return !!ws && ws.readyState === 1; },
        close: function () { stopped = true; clearInterval(pingT); clearTimeout(retryT); if (ws) ws.close(); }
      };
    }
  };
})();
