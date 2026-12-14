// 後継品を調べる／修理・不具合相談／ホーム画面に追加
// 使うもの：kouzoku.js の KOUZOKU_LIST、mail.js の email、voice.js の vqOpenWith
(function () {
    function $(id) { return document.getElementById(id); }
    function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function toHankaku(s) { return s.replace(/[Ａ-Ｚａ-ｚ０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }); }
    function key(s) { return toHankaku(s).toUpperCase().replace(/[^A-Z0-9]/g, ''); }
    function open(id) { $(id).style.display = 'flex'; }
    function close(id) { $(id).style.display = 'none'; }

    // ---------- 音声の聞き取り（短い言葉を1回だけ） ----------
    var Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    var KANA = [['ダブリュー', 'W'], ['エックス', 'X'], ['ジェイ', 'J'], ['ジェー', 'J'], ['エイチ', 'H'], ['エッチ', 'H'], ['キュー', 'Q'], ['アール', 'R'], ['ティー', 'T'], ['ディー', 'D'], ['ゼット', 'Z'], ['エー', 'A'], ['ビー', 'B'], ['シー', 'C'], ['イー', 'E'], ['エフ', 'F'], ['ジー', 'G'], ['アイ', 'I'], ['ケー', 'K'], ['ケイ', 'K'], ['エル', 'L'], ['エム', 'M'], ['エヌ', 'N'], ['オー', 'O'], ['ピー', 'P'], ['エス', 'S'], ['ユー', 'U'], ['ブイ', 'V'], ['ワイ', 'Y']];
    function kanaToLetters(t) {
        t = t.replace(/[ぁ-ゖ]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) + 0x60); });
        KANA.forEach(function (p) { t = t.split(p[0]).join(p[1]); });
        return t;
    }
    // 🎤（後継品・修理相談）：聞き取りは speech.js の NNSpeech（1つの係を使い回す）
    var curBtn = null;
    function listenOnce(btn, onText, input) {
        if (!window.NNSpeech) return;
        if (NNSpeech.useKeyboard()) { NNSpeech.focusForDictation(input); return; }   // iPhoneの2回目から：キーボードの音声入力
        if (curBtn === btn && NNSpeech.usesWhisper) { NNSpeech.listen({}); return; }   // iPhone（録音）：もう一度押すと録音をやめて文字にする
        if (curBtn === btn && NNSpeech.isIos) return;                       // iPhoneは途中で止めない（話し終わると自動で止まる）
        if (curBtn === btn) { btn.classList.remove('vq-on'); curBtn = null; NNSpeech.stop(); return; }  // 聞いている最中に押したら止める
        if (curBtn) curBtn.classList.remove('vq-on');
        curBtn = btn;
        btn.classList.add('vq-on');
        var last = '', sent = false;
        NNSpeech.listen({
            onText: function (t, fin) { last = t; if (fin && !sent) { sent = true; onText(t); } },
            onEnd: function () {
                if (!sent && last) { sent = true; onText(last); }   // 言い終わりの合図が無くても、聞き取れた分は使う
                btn.classList.remove('vq-on');
                if (curBtn === btn) curBtn = null;
            }
        });
    }

    // ---------- 後継品を調べる ----------
    function searchKouzoku(q) {
        var box = $('kzList');
        var k = key(kanaToLetters(q));
        var words = toHankaku(q).trim();
        box.innerHTML = '';
        if (!words) { box.innerHTML = '<div class="dlg-note">廃番の品番（例：KS-TLH-A）か、製品名を入れてください。</div>'; return; }
        var hits = KOUZOKU_LIST.filter(function (r) {
            var ok = r[1] && k.length >= 3 && key(r[1]).indexOf(k) >= 0;
            if (!ok && !k) ok = r[0].indexOf(words) >= 0;          // 品番の文字が無ければ製品名で探す
            return ok;
        });
        if (!hits.length) { box.innerHTML = '<div class="dlg-note">見つかりませんでした。営業担当へお問い合わせください。</div>'; return; }
        var more = hits.length > 30;
        hits.slice(0, 30).forEach(function (r) {
            var d = document.createElement('div');
            d.className = 'kz-item';
            d.innerHTML = '<div class="kz-name">' + esc(r[0]) + '</div>' +
                '<div class="kz-old">' + esc(r[1] || '（品番なし）') + ' <small>' + esc(r[2]) + '</small></div>' +
                '<div class="kz-new">→ ' + (r[4] ? '<a href="' + esc(r[4]) + '" target="_blank" rel="noopener">' + esc(r[3]) + '</a>' : '<b>' + esc(r[3]) + '</b>') +
                '<button type="button" class="kz-quote">見積へ</button></div>';
            d.querySelector('.kz-quote').onclick = function () {
                close('kouzokuDialog');
                vqOpenWith(r[3]);
            };
            box.appendChild(d);
        });
        if (more) box.insertAdjacentHTML('beforeend', '<div class="dlg-note">ほか ' + (hits.length - 30) + ' 件。品番をもう少し詳しく入れてください。</div>');
    }
    // iPhone：小さな🎤も、聞き取り用の小さなページに置き換える
    var frameMics = {};
    function mountSmallMic(btnId, onText) {
        if (frameMics[btnId] || !window.NNSpeech || !NNSpeech.useFrame) return;
        var btn = $(btnId);
        var holder = document.createElement('span');
        holder.style.cssText = 'flex-shrink:0;width:42px;display:block;';
        btn.parentNode.insertBefore(holder, btn);
        btn.style.display = 'none';
        var last = '', sent = false;
        frameMics[btnId] = NNSpeech.mountMic(holder, {
            id: btnId, small: true, width: '42px', height: btn.offsetHeight ? btn.offsetHeight + 'px' : '38px',
            onStart: function () { last = ''; sent = false; },
            onText: function (t, fin) { last = t; if (fin && !sent) { sent = true; onText(t); } },
            onEnd: function () { if (!sent && last) { sent = true; onText(last); } }
        });
    }
    function stopSmallMics() { for (var k in frameMics) frameMics[k].stop(); }

    window.showKouzokuDialog = function () {
        $('kzInput').value = '';
        $('kzMic').style.display = Rec ? '' : 'none';
        searchKouzoku('');
        open('kouzokuDialog');
        mountSmallMic('kzMic', function (t) { $('kzInput').value = kanaToLetters(t).replace(/\s+/g, ''); kzSearch(); });
    };
    window.kzSearch = function () { searchKouzoku($('kzInput').value); };
    window.kzMic = function () {
        listenOnce($('kzMic'), function (t) { $('kzInput').value = kanaToLetters(t).replace(/\s+/g, ''); kzSearch(); }, $('kzInput'));
    };

    // ---------- 修理・不具合相談 ----------
    window.showRepairDialog = function () {
        $('rpModel').value = ''; $('rpBukken').value = ''; $('rpMemo').value = '';
        [].forEach.call(document.querySelectorAll('.rp-chip'), function (c) { c.classList.remove('on'); });
        $('rpMic').style.display = Rec ? '' : 'none';
        NNPhoto.mount('rpPhotos'); NNPhoto.clear('rpPhotos');
        open('repairDialog');
        mountSmallMic('rpMic', function (t) { var m = $('rpMemo'); m.value = (m.value ? m.value + ' ' : '') + t; });
    };
    window.rpToggle = function (el) { el.classList.toggle('on'); };
    window.rpMic = function () {
        listenOnce($('rpMic'), function (t) { var m = $('rpMemo'); m.value = (m.value ? m.value + ' ' : '') + t; }, $('rpMemo'));
    };
    window.sendRepair = function () {
        var sy = [].map.call(document.querySelectorAll('.rp-chip.on'), function (c) { return c.textContent; });
        var body = '株式会社ナスタ\r\n札幌支店\r\n佐野様\r\n\r\nお世話になっております。\r\n以下の製品について修理・不具合のご相談です。\r\n\r\n' +
            '・物件名：' + $('rpBukken').value.trim() + '\r\n' +
            '・製品／品番：' + $('rpModel').value.trim() + '\r\n' +
            '・症状：' + sy.join('、') + '\r\n' +
            '・くわしい状況：' + $('rpMemo').value.trim() + '\r\n\r\n' +
            (NNPhoto.count('rpPhotos') ? '※写真を' + NNPhoto.count('rpPhotos') + '枚添付しました。' : '※写真があれば、このメールに添付してお送りします。') +
            '\r\n\r\nよろしくお願い致します。\r\n\r\n';
        close('repairDialog');
        NNPhoto.send('rpPhotos', '■修理・不具合のご相談', body);   // 写真があれば共有から写真ごと、無ければいつものメール
    };

    // ---------- ホーム画面に追加 ----------
    var standalone = window.navigator.standalone === true ||
        (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    window.showA2hsDialog = function () {
        var ua = navigator.userAgent;
        var ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        $('a2hsIos').style.display = ios ? '' : 'none';
        $('a2hsAndroid').style.display = ios ? 'none' : '';
        open('a2hsDialog');
    };
    window.a2hsShowAll = function () { $('a2hsIos').style.display = ''; $('a2hsAndroid').style.display = ''; };

    ['kouzokuDialog', 'repairDialog', 'a2hsDialog'].forEach(function (id) {
        $(id).addEventListener('click', function (e) { if (e.target === this) close(id); });
    });
    window.closeExtraDialog = function (id) { stopSmallMics(); close(id); };
    // すでにホーム画面から開いているときは、追加ボタンを出さない
    if (standalone && $('a2hsBtn')) $('a2hsBtn').style.display = 'none';
})();
