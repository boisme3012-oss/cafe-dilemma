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
    C: { title: 'Run a pilot', desc: 'Test MoMo for seven days before making a permanent decision.' }
  };

  // Case data shown in the briefing and during the rounds. No break-even or profit answers here.
  window.CAFE_FIGURES = {
    today: [['Existing daily orders', '100'], ['Average order value', 'VND 50,000'], ['Profit per order before MoMo fees', 'VND 20,000'], ['Existing daily revenue', 'VND 5,000,000'], ['Existing daily profit', 'VND 2,000,000']],
    momo:  [['Existing orders switching to MoMo', '40 per day'], ['Potential additional orders', '0–5 per day'], ['MoMo transaction fee', '1%']],
    assume: ['One order is equivalent to one cup of coffee.', 'All additional orders are paid through MoMo.', 'Existing demand remains unchanged.', 'There are no additional implementation costs in this simplified model.', 'The figures are hypothetical and are used for educational purposes only.']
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
