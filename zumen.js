/* 図面（CAD PDF）のありか
   ナスタの製品サイトが公開している、カテゴリごとのダウンロード一覧（/product/json/〇〇.json）を、必要になったときに読み込む。
   いつも製品サイトと同じ最新の内容になるので、こちらで図面の一覧を持たない（更新の手間が無い）。
   読み込めなかったときは '' を返すので、呼び出し側は製品ページの「ダウンロード」欄を開く。 */
(function () {
    'use strict';
    var BASE = 'https://www.nasta.co.jp';
    var maps = {};        // カテゴリ → { 品番: 図面PDFのパス }
    var state = {};       // カテゴリ → 'loading' | 'ok' | 'ng'
    var queue = [], busy = false, waiters = [];

    function catOf(url) { var m = String(url || '').match(/\/product\/([^\/]+)\//); return m ? m[1] : ''; }
    function clean(s) { return String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); }
    function done() { busy = false; var w = waiters; waiters = []; w.forEach(function (f) { try { f(); } catch (x) {} }); next(); }
    function next() {
        if (busy || !queue.length) return;
        busy = true;
        var cat = queue.shift(), s = document.createElement('script');
        // 一覧は「downloadDataList = [ … ]」という形の1つのファイル。読み終わったら自分の表に写して、共有の名前は消す
        s.src = BASE + '/product/json/' + cat + '.json';
        s.onload = function () {
            var list = window.downloadDataList, m = {};
            if (Array.isArray(list)) {
                list.forEach(function (x) { var k = clean(x.product_leaf_number); if (k && x.cad_pdf && !m[k]) m[k] = x.cad_pdf; });
                maps[cat] = m; state[cat] = 'ok';
            } else state[cat] = 'ng';
            try { delete window.downloadDataList; } catch (x) { window.downloadDataList = undefined; }
            s.remove(); done();
        };
        s.onerror = function () { state[cat] = 'ng'; s.remove(); done(); };
        document.head.appendChild(s);
    }

    window.NNZumen = {
        // この製品ページのカテゴリの一覧を読み込んでおく（何度呼んでもよい）。読み終わったら cb
        want: function (url, cb) {
            var cat = catOf(url);
            if (!cat) return;
            if (state[cat] === 'ok' || state[cat] === 'ng') { if (cb) cb(); return; }
            if (cb) waiters.push(cb);
            if (!state[cat]) { state[cat] = 'loading'; queue.push(cat); next(); }
        },
        // 品番の図面PDFのURL。まだ読めていない・図面が無いときは ''
        get: function (model, url) {
            var m = maps[catOf(url)];
            return m && m[model] ? BASE + m[model] : '';
        }
    };
})();
