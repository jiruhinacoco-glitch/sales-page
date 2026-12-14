// 音声の聞き取り係（ページで1つだけ作って使い回す）
// iPhone の Safari は、聞き取り係を2つ目以降に作り直すと、マイクは動いても文字が来ないことがある。
// そのため、音声見積・後継品・修理相談のどの🎤も、この1つの係を順番に使う。
(function () {
    var Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    var R = null;          // 聞き取り係（1つだけ）
    var busy = false;      // いま聞いている最中か
    var owner = null;      // いま結果を受け取る人 { onText(text, isFinal), onError(code), onEnd() }
    var pending = null;    // 前の聞き取りが終わるのを待っている人
    var wd = null;         // 終わらないときの見張り
    var nr = null;         // iPhone：文字が来ないときの見張り
    // iPhone・iPad の Safari は、同じページで2回目の聞き取りが文字にならない（Safari 側の不具合）。
    // そのため iPhone は、1回使ったら（または文字が来なければ）キーボードの音声入力に切り替える。
    var ua = navigator.userAgent;
    var ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var iosUsed = false;

    function make() {
        R = new Rec();
        R.lang = 'ja-JP';
        R.continuous = false;
        R.interimResults = true;
        R.maxAlternatives = 1;
        R.onresult = function (e) {
            if (!owner) return;
            clearTimeout(nr);
            var t = '', fin = false;
            for (var i = 0; i < e.results.length; i++) {
                t += e.results[i][0].transcript;
                if (e.results[i].isFinal) fin = true;
            }
            if (owner.onText) owner.onText(t, fin);
            if (fin) { try { R.stop(); } catch (x) {} }   // 言い終わったら、こちらから終わらせる（iPhoneで次に進めるように）
        };
        R.onerror = function (e) { if (owner && owner.onError) owner.onError(e.error); };
        R.onend = finish;
    }
    function finish() {
        clearTimeout(wd); clearTimeout(nr);
        if (ios) iosUsed = true;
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
        if (ios) {
            // 7秒たっても文字が1つも来なければ、止めてキーボードの音声入力に切り替える
            clearTimeout(nr);
            nr = setTimeout(function () {
                if (owner !== o) return;
                iosUsed = true;
                if (o.onError) o.onError('ios-no-result');
                try { R.abort(); } catch (x) {}
                setTimeout(function () { if (owner === o) { R = null; finish(); } }, 800);
            }, 7000);
        }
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
        ok: !!Rec,
        isIos: ios,
        // キーボードの音声入力を使うべきか（音声の仕組みが無い／iPhoneで1回使った）
        useKeyboard: function () { return !Rec || (ios && iosUsed); },
        // 文字の欄にカーソルを入れてキーボードを開く（ボタンを押した瞬間に呼ぶこと。あとからだとiPhoneはキーボードを開かない）
        focusForDictation: function (el) {
            try { el.focus(); var n = el.value.length; el.setSelectionRange(n, n); } catch (x) {}
        },
        isBusy: function () { return busy; },
        // 聞き取りを始める。前のが残っていれば、終わるのを待ってから始める
        listen: function (o) {
            if (!Rec) return;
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
