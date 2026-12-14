// 写真で品番を探す：品番シールやカタログのページを撮ると、写っている品番らしい文字を読み取る
// 文字読み取りは、ブラウザの中で動く Tesseract（公開の文字読み取り）。最初の1回だけ部品（数MB）を読み込む。
(function () {
    var LIB = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
    var worker = null, loading = null, onProg = null;

    function loadLib() {
        if (window.Tesseract) return Promise.resolve();
        return new Promise(function (ok, ng) {
            var s = document.createElement('script');
            s.src = LIB; s.onload = ok; s.onerror = function () { ng(new Error('lib')); };
            document.head.appendChild(s);
        });
    }
    function prepare() {
        if (worker) return Promise.resolve(worker);
        if (loading) return loading;
        loading = loadLib().then(function () {
            return Tesseract.createWorker('eng', 1, {
                logger: function (m) { if (onProg && m && typeof m.progress === 'number') onProg(m.status, m.progress); }
            });
        }).then(function (w) {
            return w.setParameters({ tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-/ ' }).then(function () { worker = w; return w; });
        }, function (e) { loading = null; throw e; });
        return loading;
    }

    // 写真を読みやすくする：大きさをそろえ、白黒にして濃淡をはっきりさせる
    function toCanvas(file) {
        return new Promise(function (ok, ng) {
            var url = URL.createObjectURL(file), img = new Image();
            img.onload = function () {
                var w = img.naturalWidth, h = img.naturalHeight, k = Math.min(2400 / Math.max(w, h), 3);
                var c = document.createElement('canvas');
                c.width = Math.round(w * k); c.height = Math.round(h * k);
                var g = c.getContext('2d');
                g.drawImage(img, 0, 0, c.width, c.height);
                URL.revokeObjectURL(url);
                var d = g.getImageData(0, 0, c.width, c.height), p = d.data, i, lo = 255, hi = 0, v;
                for (i = 0; i < p.length; i += 4) { v = p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11; p[i] = v; if (v < lo) lo = v; if (v > hi) hi = v; }
                var r = hi - lo || 1;
                for (i = 0; i < p.length; i += 4) { v = (p[i] - lo) * 255 / r; p[i] = p[i + 1] = p[i + 2] = v; }
                g.putImageData(d, 0, 0);
                ok(c);
            };
            img.onerror = function () { URL.revokeObjectURL(url); ng(new Error('image')); };
            img.src = url;
        });
    }

    // 読んだ文字から、品番らしいもの（英字＋数字のまとまり）だけを取り出す
    function pickCodes(text) {
        var t = String(text || '').toUpperCase().replace(/[‐－―–—ー]/g, '-');
        var out = [];
        t.split(/\n+/).forEach(function (line) {
            // 「K S - T L 0 4 R」のように空いたものも、つめて見る
            var m = line.match(/[A-Z]{1,4}\s?-?\s?[A-Z0-9][A-Z0-9 \-\/]{2,}/g) || [];
            m.forEach(function (x) {
                x = x.replace(/\s+/g, '').replace(/-+$/, '');
                var head = (x.replace(/-/g, '').match(/^[A-Z]+/) || [''])[0];   // 数字の前の英字が長いもの（MADEINJAPAN2019 など）は品番ではない
                if (x.length >= 4 && /\d/.test(x) && head.length >= 1 && head.length <= 6 && out.indexOf(x) < 0) out.push(x);
            });
        });
        return out;
    }

    window.NNOcr = {
        prepare: prepare,
        pickCodes: pickCodes,
        // 写真を読む。o.onProgress(文, 割合) で途中を知らせる。結果は品番らしい文字の一覧
        read: function (file, o) {
            o = o || {};
            onProg = function (st, p) {
                if (!o.onProgress) return;
                if (/recogniz/.test(st)) o.onProgress('写真の文字を読んでいます… ' + Math.round(p * 100) + '%');
                else o.onProgress('文字を読む準備中（初回のみ）…');
            };
            if (o.onProgress) o.onProgress(worker ? '写真の文字を読んでいます…' : '文字を読む準備中（初回のみ）…');
            return Promise.all([prepare(), toCanvas(file)]).then(function (a) {
                return a[0].recognize(a[1]);
            }).then(function (r) {
                onProg = null;
                return { codes: pickCodes(r && r.data && r.data.text), text: (r && r.data && r.data.text) || '' };
            }, function (e) { onProg = null; throw e; });
        }
    };
})();
