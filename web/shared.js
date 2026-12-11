/* Shared by the host page and the player page: role texts and the connection to the game server. */
(function () {
  'use strict';

  window.CAFE_ROLES = {
    manager:    { name: 'Business Manager',          short: 'Manager',    icon: 'i-manager',   desc: 'Evaluates overall benefits, risks and makes the final decision.' },
    finance:    { name: 'Finance Representative',    short: 'Finance',    icon: 'i-finance',   desc: 'Evaluates transaction fees, additional sales and profitability.' },
    marketing:  { name: 'Marketing Representative',  short: 'Marketing',  icon: 'i-marketing', desc: 'Evaluates customer demand and potential customer growth.' },
    operations: { name: 'Operations Representative', short: 'Operations', icon: 'i-ops',       desc: 'Evaluates payment experience, transaction management and operational efficiency.' }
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
