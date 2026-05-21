/* Velo embeddable chat widget — dependency-free iframe loader.
 * Usage: <script src="https://app.velo.com/widget.js" data-org="acme" defer></script>
 */
(function () {
  "use strict";
  if (window.__veloWidget) return;
  window.__veloWidget = true;

  var script = document.currentScript;
  if (!script) {
    var all = document.getElementsByTagName("script");
    for (var i = all.length - 1; i >= 0; i--) {
      if (/widget\.js(\?|$)/.test(all[i].src)) { script = all[i]; break; }
    }
  }
  var org = script && script.getAttribute("data-org");
  if (!org) { console.warn("[velo] widget missing data-org"); return; }

  var base = (script && script.getAttribute("data-base")) ||
    (script && script.src ? script.src.replace(/\/widget\.js.*$/, "") : "");

  var CHAT_SVG = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/></svg>';
  var X_SVG = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';

  var iframe = null, open = false;

  var btn = document.createElement("button");
  btn.type = "button";
  btn.setAttribute("aria-label", "Open chat");
  btn.innerHTML = CHAT_SVG;
  btn.style.cssText = "position:fixed;bottom:20px;right:20px;width:60px;height:60px;border-radius:50%;border:0;background:#0f9d7e;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 6px 24px rgba(15,157,126,.4);z-index:2147483000;transition:transform .18s ease,box-shadow .18s ease;padding:0;";
  btn.onmouseenter = function () { btn.style.transform = "scale(1.06)"; };
  btn.onmouseleave = function () { btn.style.transform = "scale(1)"; };

  function isMobile() { return window.innerWidth < 640; }

  function sizeIframe() {
    if (!iframe) return;
    if (isMobile()) {
      iframe.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0;z-index:2147483001;background:transparent;";
    } else {
      iframe.style.cssText = "position:fixed;bottom:92px;right:20px;width:384px;height:600px;max-height:calc(100vh - 112px);border:1px solid rgba(0,0,0,.08);border-radius:16px;box-shadow:0 12px 48px rgba(0,0,0,.18);z-index:2147483001;background:#fff;";
    }
  }

  function openChat() {
    if (!iframe) {
      iframe = document.createElement("iframe");
      iframe.title = "Velo chat";
      iframe.allow = "clipboard-write";
      iframe.src = base + "/embed/" + encodeURIComponent(org) + "?page=" + encodeURIComponent(location.href);
      document.body.appendChild(iframe);
    }
    iframe.style.display = "block";
    sizeIframe();
    open = true;
    btn.innerHTML = X_SVG;
    btn.setAttribute("aria-label", "Close chat");
  }

  function closeChat() {
    if (iframe) iframe.style.display = "none";
    open = false;
    btn.innerHTML = CHAT_SVG;
    btn.setAttribute("aria-label", "Open chat");
  }

  function toggle() { open ? closeChat() : openChat(); }

  btn.onclick = toggle;

  window.addEventListener("message", function (e) {
    var d = e.data;
    if (!d || typeof d !== "object") return;
    if (d.type === "velo:close") closeChat();
    if (d.type === "velo:resize" && iframe && !isMobile() && typeof d.height === "number") {
      iframe.style.height = Math.min(d.height, window.innerHeight - 112) + "px";
    }
  });

  window.addEventListener("resize", function () { if (open) sizeIframe(); });

  function mount() { document.body.appendChild(btn); }
  if (document.body) mount();
  else document.addEventListener("DOMContentLoaded", mount);

  window.veloWidget = { open: openChat, close: closeChat };
})();
