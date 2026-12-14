// 音声で見積依頼：話した言葉から品番の候補を出し、選んだ品番と数量で見積依頼メールを作る
// 使うもの：hinban.js の HINBAN_LIST、mail.js の email
(function () {
    var Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    var rec = null;          // 聞き取り中のもの
    var listening = false;
    var picked = [];         // 選んだ品番 [{model, qty, haiban}]

    // アルファベットの読み（長いものから先に置き換える）
    var KANA_LETTERS = [
        ['ダブリュー', 'W'], ['エックス', 'X'], ['ジェイ', 'J'], ['ジェー', 'J'], ['エイチ', 'H'], ['エッチ', 'H'],
        ['キュー', 'Q'], ['アール', 'R'], ['ティー', 'T'], ['ディー', 'D'], ['ゼット', 'Z'],
        ['エー', 'A'], ['エイ', 'A'], ['ビー', 'B'], ['シー', 'C'], ['イー', 'E'], ['エフ', 'F'], ['ジー', 'G'],
        ['アイ', 'I'], ['ケー', 'K'], ['ケイ', 'K'], ['エル', 'L'], ['エム', 'M'], ['エヌ', 'N'], ['オー', 'O'],
        ['ピー', 'P'], ['エス', 'S'], ['ユー', 'U'], ['ブイ', 'V'], ['ワイ', 'Y']
    ];

    function toKatakana(s) {
        return s.replace(/[ぁ-ゖ]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) + 0x60); });
    }
    function toHankaku(s) {
        return s.replace(/[Ａ-Ｚａ-ｚ０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); });
    }
    // 話した言葉を、品番と比べられる形にする（英大文字と数字だけ）
    function normSpeech(text) {
        var s = toHankaku(toKatakana(text)).toUpperCase();
        s = s.replace(/ハイフン|ノ|の/g, '');
        KANA_LETTERS.forEach(function (p) { s = s.split(p[0]).join(p[1]); });
        return s;
    }
    function normModel(m) {
        return toHankaku(m).toUpperCase().replace(/[（(][^）)]*[）)]/g, '').replace(/[^A-Z0-9]/g, '');
    }

    // 数量（「3台」「2個」など）を読む。無ければ空
    function readQty(text) {
        var m = toHankaku(text).match(/(\d+)\s*(台|個|セット|set|つ|枚|本|戸|基)/i);
        return m ? m[1] : '';
    }

    // 希望納期（「来月末」「12月20日まで」「至急」など）を読む。無ければ空
    var NOUKI_RE = /(\d{1,2}月\d{1,2}日|\d{1,2}月(末|中|上旬|中旬|下旬)|来月(末|中|上旬|中旬|下旬)?|今月(末|中)?|再来週|来週(中|末)?|今週(中|末)?|年内|年度内|至急|急ぎ|なるべく早く|できるだけ早く)(まで|までに|中に)?/;
    function readNouki(text) {
        var m = toHankaku(text).match(NOUKI_RE);
        return m ? m[0] : '';
    }
    // 物件名（「物件名は◯◯」「◯◯マンション」「◯◯様邸」など）を読む。無ければ空
    function readBukken(text) {
        var t = toHankaku(text);
        var m = t.match(/(?:物件名?|現場名?)(?:は|が|:|：)\s*([^\s、。,]+?)(?:で|の|、|。|\s|です|$)/);
        if (m) return m[1];
        m = t.match(/([^\s、。,をはがでにのと]{1,20}?(?:マンション|ハイツ|アパート|ビル|コーポ|レジデンス|ハウス|団地|荘|寮|様邸|邸))/);
        return m ? m[1] : '';
    }

    // 候補を探す。点数の高い順に最大8件
    function findCandidates(text) {
        var nk = readNouki(text);
        if (nk) text = toHankaku(text).replace(nk, ' ');   // 日付の数字を品番とまちがえないように
        var sp = normSpeech(text);
        var flat = sp.replace(/[^A-Z0-9]/g, '');
        var nums = (sp.match(/\d{2,}/g) || []);
        var wantPost = /ポスト/.test(text);
        var wantBox = /宅配|ボックス|BOX/i.test(text);
        var out = [];
        HINBAN_LIST.forEach(function (row, idx) {
            var key = normModel(row[0]);
            var score = 0;
            if (key && flat.indexOf(key) >= 0) {
                score = 100 + key.length;                  // 品番がまるごと聞き取れた
            } else {
                var main = (key.match(/\d{2,}/) || [''])[0]; // 品番の中の主な数字（301 など）
                if (main && nums.indexOf(main) >= 0) {
                    score = 50;
                    var letters = key.replace(/^KS/, '').match(/^[A-Z]+/);
                    if (letters && flat.indexOf(letters[0]) >= 0) score += 20;  // MB・TLP など
                }
            }
            if (score > 0) {
                if (wantPost && row[1].indexOf('ポスト') === 0) score += 10;
                if (wantBox && row[1].indexOf('宅配') >= 0) score += 10;
                if (!row[2]) score += 5;                    // 廃番でないものを先に
                out.push({ model: row[0], cat: row[1], haiban: row[2], score: score, idx: idx });
            }
        });
        out.sort(function (a, b) { return b.score - a.score || a.idx - b.idx; });
        out = out.slice(0, 8);
        // 一覧に無い品番らしい文字（英字2つ以上＋数字）も候補にする
        var raw = sp.replace(/[^A-Z0-9-]/g, ' ').match(/[A-Z]{2,}[A-Z0-9-]*\d[A-Z0-9-]*/g) || [];
        raw.forEach(function (r) {
            var k = r.replace(/-/g, '');
            var known = HINBAN_LIST.some(function (row) { return normModel(row[0]).indexOf(k) >= 0; });
            if (!known && !out.some(function (o) { return o.model === r; })) {
                out.push({ model: r, cat: '一覧にない品番', haiban: 0, score: 1, idx: 9999 });
            }
        });
        return out;
    }

    function $(id) { return document.getElementById(id); }

    function setStatus(t) { $('vqStatus').textContent = t; }

    // 物件名・納期の欄は、手で直していなければ話した内容から入れ直す
    function fillField(id, val) {
        var el = $(id);
        if (el.dataset.manual === '1') return;
        el.value = val;
    }

    function renderCandidates() {
        var box = $('vqCands');
        var text = $('vqText').value.trim();
        fillField('vqBukken', readBukken(text));
        fillField('vqNouki', readNouki(text));
        box.innerHTML = '';
        if (!text) return;
        var list = findCandidates(text);
        if (!list.length) {
            box.innerHTML = '<div style="font-size:12px; color:#888;">品番の候補が見つかりません。品番の数字（例：301）も話してみてください。</div>';
            return;
        }
        var qty = readQty(text);
        list.forEach(function (c) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'vq-cand';
            b.innerHTML = '<span class="vq-cand-model"></span><span class="vq-cand-cat"></span>';
            b.querySelector('.vq-cand-model').textContent = c.model;
            b.querySelector('.vq-cand-cat').textContent = c.haiban ? '廃番' : c.cat;
            if (c.haiban) b.classList.add('vq-haiban');
            b.onclick = function () { addPicked(c.model, qty, c.haiban); };
            box.appendChild(b);
        });
    }

    function addPicked(model, qty, haiban) {
        var hit = picked.filter(function (p) { return p.model === model; })[0];
        if (hit) { if (qty) hit.qty = qty; }
        else picked.push({ model: model, qty: qty || '1', haiban: haiban });
        renderPicked();
    }

    function renderPicked() {
        var box = $('vqPicked');
        box.innerHTML = '';
        $('vqPickedWrap').style.display = picked.length ? 'block' : 'none';
        $('vqSend').disabled = !picked.length;
        $('vqSend').style.opacity = picked.length ? '1' : '0.45';
        picked.forEach(function (p, i) {
            var row = document.createElement('div');
            row.className = 'vq-row';
            row.innerHTML = '<span class="vq-row-model"></span>' +
                '<input type="number" min="1" inputmode="numeric" class="vq-qty"><span class="vq-unit">台</span>' +
                '<button type="button" class="vq-del">×</button>';
            row.querySelector('.vq-row-model').textContent = p.model + (p.haiban ? '（廃番）' : '');
            var q = row.querySelector('.vq-qty');
            q.value = p.qty;
            q.oninput = function () { p.qty = q.value; };
            row.querySelector('.vq-del').onclick = function () { picked.splice(i, 1); renderPicked(); };
            box.appendChild(row);
        });
    }

    // 聞き取りの状態を必ず元に戻す（スマホでは「聞き終わった」の合図が来ないことがあるため、合図を待たずに戻す）
    var guard = null;
    function resetMic(msg) {
        listening = false;
        if (guard) { clearTimeout(guard); guard = null; }
        $('vqMic').classList.remove('vq-on');
        $('vqMicLabel').textContent = '押して話す';
        if (msg) setStatus(msg);
        else if ($('vqStatus').textContent === '聞いています…') setStatus('候補から品番を選んでください');
    }
    function stopMic() {
        var r = rec; rec = null;
        if (r) { r.onresult = r.onerror = r.onend = null; try { r.abort(); } catch (e) {} }
        resetMic();
    }

    function startListen() {
        if (!Rec) return;
        if (listening) { stopMic(); return; }     // 2回目に押したら、その場で止めて元に戻す
        stopMic();                                 // 前の聞き取りが残っていたら捨てる
        var me = new Rec();
        rec = me;
        me.lang = 'ja-JP';
        me.interimResults = true;
        me.continuous = false;
        var base = $('vqText').value.trim();
        me.onresult = function (e) {
            if (rec !== me) return;
            var t = '';
            for (var i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
            $('vqText').value = (base ? base + ' ' : '') + t;
            renderCandidates();
        };
        me.onerror = function (e) {
            if (rec !== me) return;
            rec = null;
            resetMic(e.error === 'not-allowed' || e.error === 'service-not-allowed'
                ? 'マイクが使えません。ブラウザの設定でマイクを許可してください。'
                : e.error === 'no-speech' ? '声が聞こえませんでした。もう一度押して話してください。'
                : '聞き取れませんでした（' + e.error + '）。もう一度押して話してください。');
        };
        me.onend = function () {
            if (rec !== me) return;
            rec = null;
            resetMic();
        };
        listening = true;
        $('vqMic').classList.add('vq-on');
        $('vqMicLabel').textContent = '聞いています（押すと止まる）';
        setStatus('聞いています…');
        guard = setTimeout(function () { if (rec === me) stopMic(); }, 20000);  // 20秒たっても終わらなければ止める
        try { me.start(); }
        catch (e) { rec = null; resetMic('マイクを始められませんでした。もう一度押してください。'); }
    }
    // ほかのアプリへ切り替えたら止めておく（戻ったときにボタンが固まらないように）
    document.addEventListener('visibilitychange', function () { if (document.hidden && listening) stopMic(); });

    window.showVoiceDialog = function (keepPicked) {
        if (keepPicked !== true) picked = [];
        $('vqText').value = '';
        ['vqBukken', 'vqNouki'].forEach(function (id) { $(id).value = ''; $(id).dataset.manual = ''; });
        $('vqCands').innerHTML = '';
        renderPicked();
        stopMic();
        if (Rec) {
            $('vqMicWrap').style.display = 'block';
            setStatus('例：「ポストの KS-MB301S を 3台」');
        } else {
            $('vqMicWrap').style.display = 'none';
            setStatus('このブラウザでは音声が使えません。下の欄に品番を入力してください。');
        }
        $('voiceDialog').style.display = 'flex';
    };
    window.closeVoiceDialog = function () {
        stopMic();
        $('voiceDialog').style.display = 'none';
    };
    window.vqMic = startListen;
    window.vqTyped = renderCandidates;
    // 手で書き換えた欄は、そのあと話しても上書きしない
    window.vqManual = function (el) { el.dataset.manual = el.value ? '1' : ''; };
    // ほかの画面（後継品を調べる）から品番を足して、見積の画面を開く
    window.vqOpenWith = function (model) {
        picked = [];
        showVoiceDialog(true);
        addPicked(model, '1', 0);
    };
    window.vqParse = { bukken: readBukken, nouki: readNouki };

    // 選んだ品番と数量を入れた見積依頼メールを開く
    window.sendVoiceQuote = function () {
        if (!picked.length) return;
        var lines = '';
        picked.forEach(function (p, i) {
            lines += '・製品' + (i + 1) + '：' + p.model + (p.haiban ? '（廃番・後継品のご提案希望）' : '') + '\r\n' +
                     '・数量：' + (p.qty || '') + '\r\n\r\n';
        });
        var body = '株式会社ナスタ\r\n札幌支店\r\n佐野様\r\n\r\nお世話になっております。\r\n以下の内容で見積をお願いします。\r\n\r\n' +
            '・物件名：' + $('vqBukken').value.trim() + '\r\n・依頼先様：\r\n\r\n' + lines +
            '・希望納期：' + $('vqNouki').value.trim() + '\r\n・相談/質問事項：\r\n\r\n' +
            '（音声入力の内容：' + $('vqText').value.trim() + '）\r\n\r\nよろしくお願い致します。\r\n\r\n';
        closeVoiceDialog();
        window.location.href = 'mailto:' + email + '?subject=' + encodeURIComponent('■見積依頼（音声）') + '&body=' + encodeURIComponent(body);
    };
})();
