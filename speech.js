// 音声の聞き取り係（ページで1つだけ作って使い回す）
// ・iPhone / iPad：ページの中の聞き取り（Safari）は使わない。毎回の許可の確認、文字にならない不具合（WebKit 321436）が
//   あり安定しないため、最初からキーボードの音声入力を使う（useKeyboard が true）。
// ・Android / パソコン：ブラウザの聞き取りを使う。音声見積・後継品・修理相談のどの🎤も、この1つの係を順番に使う。
(function () {
    var Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    var ua = navigator.userAgent;
    var ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var R = null;          // 聞き取り係（1つだけ）
    var busy = false;      // いま聞いている最中か
    var owner = null;      // いま結果を受け取る人 { onText(text, isFinal), onError(code), onEnd() }
    var pending = null;    // 前の聞き取りが終わるのを待っている人
    var wd = null;         // 終わらないときの見張り

    function make() {
        var me = R = new Rec();
        R.lang = 'ja-JP';
        R.continuous = false;
        R.interimResults = true;
        R.maxAlternatives = 1;
        R.onresult = function (e) {
            if (!owner) return;
            var t = '', fin = false;
            for (var i = 0; i < e.results.length; i++) {
                t += e.results[i][0].transcript;
                if (e.results[i].isFinal) fin = true;
            }
            if (owner.onText) owner.onText(t, fin);
            if (fin) { try { R.stop(); } catch (x) {} }      // 言い終わったら、こちらから終わらせる
        };
        R.onerror = function (e) {
            if (R !== me) return;                            // 作り直す前の古い係からの知らせは捨てる
            if (owner && owner.onError) owner.onError(e.error);
        };
        R.onend = function () {
            if (R !== me) return;
            finish();
        };
    }
    function finish() {
        clearTimeout(wd);
        busy = false;
        var o = owner; owner = null;
        if (o && o.onEnd) o.onEnd();
        if (pending) { var p = pending; pending = null; begin(p); }
    }
    function begin(o) {
        if (!R) make();
        owner = o;
        busy = true;
        clearTimeout(wd);
        // 20秒たっても終わらなければ止める。止めても終わりの合図が来なければ、係を作り直す
        wd = setTimeout(function () {
            if (owner !== o) return;
            try { R.abort(); } catch (x) {}
            setTimeout(function () { if (owner === o) { R = null; finish(); } }, 1500);
        }, 20000);
        try { R.start(); }
        catch (e) {
            // 前の聞き取りがまだ残っていた：作り直してもう一度
            try { R.abort(); } catch (x) {}
            make();
            try { R.start(); }
            catch (e2) { busy = false; owner = null; if (o.onError) o.onError('start-failed'); if (o.onEnd) o.onEnd(); }
        }
    }

    window.NNSpeech = {
        ok: !!Rec || ios,
        isIos: ios,
        usesWhisper: false,                  // 録音して文字にする方式は廃止（呼び出し側の分岐のために残してある）
        useFrame: false,                     // 小さなページ方式も廃止
        prepare: function () {},
        mountMic: function () { return { stop: function () {}, isOn: function () { return false; } }; },
        // キーボードの音声入力を使うべきか（iPhone・iPad は常に／聞き取りの仕組みが無いブラウザ）
        useKeyboard: function () { return ios || !Rec; },
        // 文字の欄にカーソルを入れてキーボードを開く（ボタンを押した瞬間に呼ぶこと。あとからだとiPhoneはキーボードを開かない）
        focusForDictation: function (el) {
            try { el.focus(); var n = el.value.length; el.setSelectionRange(n, n); } catch (x) {}
        },
        isBusy: function () { return busy; },
        // 聞き取りを始める。前のが残っていれば、終わるのを待ってから始める
        listen: function (o) {
            if (!Rec || ios) return;
            if (!busy) { begin(o); return; }
            var old = owner; owner = null;
            if (old && old.onEnd) old.onEnd();
            pending = o;
            try { R.abort(); } catch (x) {}
            setTimeout(function () {             // 終わりの合図が来ないときは、待たずに始める
                if (pending === o) { pending = null; busy = false; begin(o); }
            }, 1200);
        },
        // 止める（言いかけの文字は、そのまま届く）
        stop: function () {
            pending = null;
            if (!busy) return;
            var o = owner;
            try { R.stop(); } catch (x) {}
            setTimeout(function () {
                if (!busy || owner !== o) return;
                try { R.abort(); } catch (x) {}
                setTimeout(function () { if (busy && owner === o) { R = null; finish(); } }, 1000);
            }, 1500);
        }
    };
})();
