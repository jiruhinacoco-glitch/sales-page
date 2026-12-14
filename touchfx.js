/* タッチの光と、なぞって押す仕組み（納まりナビと同じ考え方）
   ・画面に触れると、指の下に青い光が出る。指を動かすと光も付いてくる。離すと輪が広がって消える。
   ・ボタンの上に指を置いて、そのまま別のボタンへなぞると、指の下のボタンが選ばれた色になる。指を離した所のボタンが押される。
   ・ふつうのタップは今までどおり。なぞりか画面の送り（スクロール）かは、最初に指が動いた向きで決める。 */
(function () {
    'use strict';
    if (window.__nnTouchFx) return; window.__nnTouchFx = 1;

    var st = document.createElement('style');
    st.textContent =
        // 光は「画面ぴったりで、はみ出しを切る入れ物」の中に出す。画面の端で光が外へはみ出すと、
        // iPhone の Safari が「ページが横に広い」と見て全体を縮めてしまい、指と光の位置もずれていくため
        '.nn-tfx-layer{position:fixed;left:0;top:0;width:100%;height:100%;overflow:hidden;pointer-events:none;z-index:2147483646;}' +
        '.nn-tfx{position:absolute;left:0;top:0;pointer-events:none;width:30px;height:30px;margin:-15px 0 0 -15px;border-radius:50%;' +
        'background:radial-gradient(circle,#fff 0%,#fff 22%,rgba(120,190,255,.95) 45%,rgba(40,120,255,.55) 68%,transparent 74%);' +
        'box-shadow:0 0 14px 6px rgba(60,150,255,.45);transition:opacity .12s;will-change:transform;}' +
        '.nn-tfx.out{animation:nnTfxOut .5s ease-out forwards;}' +
        '.nn-tfx::after{content:"";position:absolute;inset:-8px;border-radius:50%;border:3px solid rgba(90,170,255,.95);opacity:0;}' +
        '.nn-tfx.in::after{animation:nnTfxRing .55s ease-out forwards;}' +
        '.nn-tfx.out::after{animation:nnTfxRing .5s ease-out forwards;}' +
        '@keyframes nnTfxRing{0%{opacity:1;transform:scale(.6)}100%{opacity:0;transform:scale(1.6)}}' +
        '@keyframes nnTfxOut{0%{opacity:1}100%{opacity:0}}' +
        '.nn-slide-on{outline:3px solid #5aaaff !important;outline-offset:-3px !important;filter:brightness(1.18) !important;}' +
        'button,a,[onclick]{-webkit-tap-highlight-color:transparent;}';
    (document.head || document.documentElement).appendChild(st);

    /* ---- 光 ---- */
    var g = null, gid = null;
    var layer = null;
    function getLayer() {
        if (!layer || !layer.isConnected) {
            layer = document.createElement('div'); layer.className = 'nn-tfx-layer';
            document.body.appendChild(layer);
        }
        return layer;
    }
    function place(x, y) { if (g) g.style.transform = 'translate(' + x + 'px,' + y + 'px)'; }
    function down(e) {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (g) { var o = g; o.classList.add('out'); setTimeout(function () { o.remove(); }, 520); }
        g = document.createElement('div'); g.className = 'nn-tfx in'; gid = e.pointerId;
        place(e.clientX, e.clientY);
        getLayer().appendChild(g);
    }
    function move(e) { if (g && e.pointerId === gid) place(e.clientX, e.clientY); }
    function up(e) {
        if (!g || (e && e.pointerId !== gid)) return;
        var o = g; g = null; gid = null;
        o.classList.remove('in'); void o.offsetWidth; o.classList.add('out');
        setTimeout(function () { o.remove(); }, 520);
    }
    addEventListener('pointerdown', down, { passive: true, capture: true });
    addEventListener('pointermove', move, { passive: true, capture: true });
    addEventListener('pointerup', up, { passive: true, capture: true });
    addEventListener('pointercancel', function (e) { if (g && e.pointerId === gid) { /* 画面の送りが始まった：光は指を追えないので消す */ up(e); } }, { passive: true, capture: true });
    // 画面の送りで pointer が止まっても、指の位置は touchmove で追う
    addEventListener('touchmove', function (e) { if (!g && S && S.slid) return; var t = e.touches && e.touches[0]; if (g && t) place(t.clientX, t.clientY); }, { passive: true, capture: true });

    /* ---- なぞって押す ---- */
    var SEL = 'button,a[href],[onclick],[role="button"],label[for]';
    var NO = 'input,select,textarea,canvas,video,iframe,[data-noslide]';
    function pressable(el) {
        for (; el && el.nodeType === 1 && el !== document.body && el !== document.documentElement; el = el.parentElement) {
            if (el.matches(NO)) return null;
            if (el.matches(SEL)) return el.disabled ? null : el;
        }
        return null;
    }
    function scrollDirs(el) {
        var v = false, h = false;
        for (; el && el.nodeType === 1; el = el.parentElement) {
            var cs = getComputedStyle(el), oy = cs.overflowY, ox = cs.overflowX, root = (el === document.documentElement || el === document.body);
            if (root && document.body.style.position === 'fixed') continue;   // ウィンドウを開いているあいだは後ろのページは送れない
            if ((root || oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 2 && oy !== 'hidden') v = true;
            if ((root || ox === 'auto' || ox === 'scroll') && el.scrollWidth > el.clientWidth + 2 && ox !== 'hidden') h = true;
        }
        return { v: v, h: h };
    }
    var S = null;
    function off() { if (S && S.cur) S.cur.classList.remove('nn-slide-on'); }
    addEventListener('touchstart', function (e) {
        off(); S = null;
        if (!e.touches || e.touches.length !== 1) return;
        var p = pressable(e.target); if (!p) return;
        var t = e.touches[0];
        S = { cur: null, x: t.clientX, y: t.clientY, slid: false, dirs: scrollDirs(e.target) };
    }, { passive: true, capture: true });
    addEventListener('touchmove', function (e) {
        if (!S) return;
        if (e.touches.length !== 1) { off(); S = null; return; }
        var t = e.touches[0], dx = t.clientX - S.x, dy = t.clientY - S.y;
        if (!S.slid) {
            if (e.cancelable === false) { S = null; return; }
            if (Math.hypot(dx, dy) < 4) return;
            var vert = Math.abs(dy) >= Math.abs(dx);
            if ((vert && S.dirs.v) || (!vert && S.dirs.h)) { S = null; return; }   // 送れる向き＝画面の送りに任せる
            S.slid = true;
        }
        if (e.cancelable) e.preventDefault();
        if (g) place(t.clientX, t.clientY);
        var u = document.elementFromPoint(t.clientX, t.clientY), p = u ? pressable(u) : null;
        if (p !== S.cur) { off(); S.cur = p; if (p) p.classList.add('nn-slide-on'); }
    }, { passive: false, capture: true });
    addEventListener('touchend', function (e) {
        var s = S; off(); S = null;
        if (!s || !s.slid) return;
        var t = e.changedTouches && e.changedTouches[0]; if (!t) return;
        if (Math.hypot(t.clientX - s.x, t.clientY - s.y) < 12) return;
        var u = document.elementFromPoint(t.clientX, t.clientY), p = u ? pressable(u) : null;
        if (e.cancelable) e.preventDefault();
        if (p) { try { p.click(); } catch (x) {} }
    }, { passive: false, capture: true });
    addEventListener('touchcancel', function () { off(); S = null; }, { passive: true, capture: true });

    /* ---- つまんでも小さくしない（広げて拡大はできる） ----
       iPhone は、指を内側へつまむと、指を離すまでのあいだページ全体を100%より小さく見せる。
       いまの倍率が100%以下のときに、指の間が狭まる動きだけを止める。 */
    function zoom() { return (window.visualViewport && visualViewport.scale) || 1; }
    var pinchD = 0;
    function dist(t) { return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY); }
    addEventListener('touchstart', function (e) { pinchD = (e.touches && e.touches.length === 2) ? dist(e.touches) : 0; }, { passive: true, capture: true });
    addEventListener('touchmove', function (e) {
        if (!e.touches || e.touches.length !== 2) return;
        var d = dist(e.touches);
        if (pinchD && d < pinchD - 0.5 && zoom() <= 1.01 && e.cancelable) e.preventDefault();   // 100%で、さらに縮めようとしている
        pinchD = d;
    }, { passive: false, capture: true });
    // Safari の「つまむ動き」の知らせ（scale が1より小さい＝縮める向き）
    function gest(e) { if (e.scale < 1 && zoom() <= 1.01) e.preventDefault(); }
    addEventListener('gesturestart', function (e) { /* 始まりは止めない（広げる拡大を残すため） */ }, { passive: true });
    addEventListener('gesturechange', gest, { passive: false });
})();
