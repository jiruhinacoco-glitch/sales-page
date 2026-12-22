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
    // 1回聞き取れたら、このタブを閉じるまで覚えておく（ページを開き直しても Safari の聞き取りは戻らないため）
    var iosUsed = false;
    try { iosUsed = sessionStorage.getItem('nnIosUsed') === '1'; } catch (x) {}
    function markUsed() { if (!ios || iosUsed) return; iosUsed = true; try { sessionStorage.setItem('nnIosUsed', '1'); } catch (x) {} }

    function make() {
        var me = R = new Rec();
        R.lang = 'ja-JP';
        R.continuous = false;
        R.interimResults = true;
        R.maxAlternatives = 1;
        R.onresult = function (e) {
            if (!owner) return;
            clearTimeout(nr);
            heard = true;
            markUsed();
            var t = '', fin = false;
            for (var i = 0; i < e.results.length; i++) {
                t += e.results[i][0].transcript;
                if (e.results[i].isFinal) fin = true;
            }
            if (owner.onText) owner.onText(t, fin);
            // 言い終わったら、こちらから終わらせる。ただし iPhone は途中で止めると、そのあと Safari を閉じるまで
            // 二度と文字にならない（Safari の不具合 WebKit 321436）。iPhone は自然に終わるのを待つ。
            if (fin && !ios) { try { R.stop(); } catch (x) {} }
        };
        R.onerror = function (e) {
            if (R !== me) return;                  // 作り直す前の古い係からの知らせは捨てる
            // iPhone：Siri・音声入力が切ってある機種などは、標準の聞き取りがすぐ断られる → 録音方式へ切り替える
            if (ios && owner && !heard && SW_ERR.indexOf(e.error) >= 0 && wOk) { goDeaf(owner); return; }
            if (owner && owner.onError) owner.onError(e.error);
        };
        R.onend = function () {
            if (R !== me) return;
            // iPhone：文字が1つも来ないまま、始めてすぐ終わった（機種によって起きる）→ 録音方式へ切り替える
            if (ios && owner && !heard && t0 && Date.now() - t0 < 3000 && wOk) { goDeaf(owner); return; }
            finish();
        };
    }
    var heard = false, t0 = 0;
    var SW_ERR = ['service-not-allowed', 'not-allowed', 'audio-capture', 'network', 'language-not-supported'];
    function finish() {
        clearTimeout(wd); clearTimeout(nr);
        busy = false;
        toRec();   // iPhone：1回聞き取れたら、次からは録音して文字にする方式で（ボタンのまま話せる）
        var o = owner; owner = null;
        if (o && o.onEnd) o.onEnd();
        if (pending) { var p = pending; pending = null; begin(p); }
    }
    // iPhone：聞き取りの前に短い声（「どうぞ」）を流し、言い終わってから聞き取りを始める。
    // こうすると2回目以降も文字になる、と Safari の不具合の報告（WebKit 321436）にある回避方法。
    function cue(go) {
        var ss = window.speechSynthesis, U = window.SpeechSynthesisUtterance;
        var done = false;
        function g() { if (done) return; done = true; setTimeout(go, 400); }
        if (!ss || !U) { g(); return; }
        try {
            ss.cancel();
            var u = new U('どうぞ');
            u.lang = 'ja-JP';
            u.rate = 1.1;
            u.onend = g;
            u.onerror = g;
            ss.speak(u);
        } catch (e) { g(); }
        setTimeout(g, 3000);                      // 声の終わりの合図が来なくても、3秒で始める
    }
    // iPhone：ふだんは Safari の聞き取り（品番の英字・数字に強い）。Safari が聞こえなくなったら（不具合 WebKit 321436）、
    // そこから先は録音して端末の中で文字にする方式（whisper.js）に切り替える
    var wOk = ios && window.NNWhisper && NNWhisper.ok;
    var useW = false;
    // iPhone の2回目から：Safari の聞き取りは文字にならないので、録音して端末の中で文字にする方式に切り替える。
    // 文字起こしの部品はこの時点で読み込み始めておき、2回目を押したときに待たせない。
    // iPhone は最初からキーボードの音声入力だけを使う。Safari の聞き取りは、毎回の許可の確認・「どうぞ」の待ち・
    // 文字にならない不具合（WebKit 321436）があり、安定しないため。キーボードの音声入力は許可の確認も待ちも無い。
    var IOS_KEYBOARD_ONLY = true;
    var AUTO_REC = false;   // 2回目から録音方式にするか。false＝2回目からはキーボードの音声入力（本人の希望）
    function toRec() { if (AUTO_REC && ios && iosUsed && wOk && !useW) { useW = true; NNWhisper.prepare().catch(function () {}); } }
    toRec();
    function goDeaf(o) {                          // Safari が聞こえなくなった：録音方式へ切り替える
        if (!wOk || owner !== o) return;
        useW = true;
        NNWhisper.prepare().catch(function () {});
        if (o.onError) o.onError('ios-deaf');
        // もう Safari の聞き取りは使わないので、終わらせてマイクを手放させる（つかんだままだと録音に音が来ない）
        var old = R; R = null;
        try { old && old.abort(); } catch (x) {}
        finish();
    }
    function beginW(o) {
        owner = o; busy = true;
        NNWhisper.record({
            onStart: function () { if (owner === o && o.onStatus) o.onStatus('聞いています… 話し終わると自動で止まります'); },
            onStatus: function (m) { if (owner === o && o.onStatus) o.onStatus(m); },
            onText: function (t, fin) { if (owner === o && o.onText) o.onText(t, fin); },
            onError: function (c) { if (owner === o && o.onError) o.onError(c); },
            onEnd: function () { if (owner === o) finish(); }
        });
    }
    function begin(o) {
        if (useW) { beginW(o); return; }
        if (ios) { R = null; make(); }            // iPhone：毎回新しい係で
        else if (!R) make();
        owner = o;
        busy = true;
        clearTimeout(wd);
        if (ios) {
            // iPhone は止めない（止めると次から文字にならない）。25秒たっても終わらなければ、受け取りだけやめる
            wd = setTimeout(function () { if (owner === o) { R = null; finish(); } }, 25000);
            cue(function () {
                if (owner !== o) { busy = false; return; }
                // 始めてから8秒、何も文字が来なければ「聞こえなくなった」とみなす
                clearTimeout(nr);
                nr = setTimeout(function () { goDeaf(o); }, 8000);
                heard = false; t0 = Date.now();
                try { R.start(); }
                catch (e) {
                    if (wOk) { goDeaf(o); return; }       // 標準の聞き取りが始められない → 録音方式へ
                    busy = false; owner = null; if (o.onError) o.onError('start-failed'); if (o.onEnd) o.onEnd();
                }
            });
            return;
        }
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

    // ---------- iPhone 用：聞き取り用の小さなページを🎤の場所に埋め込む ----------
    var frames = {};
    function frameSrc(f) {
        return 'mic.html?v=20261215f&id=' + encodeURIComponent(f.id) + '&s=' + (f.o.small ? 1 : 0) +
            '&label=' + encodeURIComponent(f.o.label || '押して話す') + '&r=' + Date.now();
    }
    function newFrame(f) {
        var el = document.createElement('iframe');
        el.src = frameSrc(f);
        el.setAttribute('allow', 'microphone');
        el.setAttribute('title', '音声入力');
        el.style.cssText = 'border:0;display:block;background:transparent;width:' + (f.o.width || '100%') + ';height:' + (f.o.height || '48px') + ';';
        return el;
    }
    function rebuild(f) {                     // 使い終わったら作り直す（次も「開いたばかりの1回目」になる）
        var el = newFrame(f);
        if (f.el && f.el.parentNode) f.el.parentNode.replaceChild(el, f.el);
        f.el = el;
    }
    window.addEventListener('message', function (e) {
        var d = e.data;
        if (!d || !d.nnmic || !frames[d.nnmic]) return;
        var f = frames[d.nnmic];
        if (!f.el || e.source !== f.el.contentWindow) return;   // 作り直す前の古いページからの知らせは捨てる
        if (d.ev === 'start') { f.on = true; if (f.o.onStart) f.o.onStart(); }
        else if (d.ev === 'text') { if (f.o.onText) f.o.onText(d.text || '', !!d.fin); }
        else if (d.ev === 'error') { if (f.o.onError) f.o.onError(d.code); }
        else if (d.ev === 'end') {
            f.on = false;
            if (f.o.onEnd) f.o.onEnd();
            setTimeout(function () { if (!f.on) rebuild(f); }, 300);
        }
    });
    function mountMic(holder, o) {
        var f = frames[o.id] || { id: o.id };
        f.o = o;
        frames[o.id] = f;
        if (!f.el || !holder.contains(f.el)) { f.el = newFrame(f); holder.appendChild(f.el); }
        return {
            stop: function () { if (f.on && f.el && f.el.contentWindow) f.el.contentWindow.postMessage({ nnmicCmd: 'stop' }, '*'); },
            isOn: function () { return !!f.on; }
        };
    }

    window.NNSpeech = {
        ok: !!Rec || !!wOk,
        get usesWhisper() { return useW; },
        prepare: function () { if (useW) NNWhisper.prepare().catch(function () {}); },
        isIos: ios,
        // キーボードの音声入力を使うべきか（音声の仕組みが無い／iPhoneで1回聞き取れた＝2回目からは Safari の聞き取りが文字にならない）
        useKeyboard: function () { return (!Rec && !useW) || (ios && IOS_KEYBOARD_ONLY) || (ios && iosUsed && !useW && !(AUTO_REC && wOk)); },   // 録音方式が使える iPhone ではキーボードにしない
        // iPhone は🎤を「聞き取り用の小さなページ（mic.html）」にして、使うたびに作り直す
        useFrame: false,   // 小さなページ方式は効かなかった（WebKit 321436 の報告でも同じ）
        mountMic: mountMic,
        // 文字の欄にカーソルを入れてキーボードを開く（ボタンを押した瞬間に呼ぶこと。あとからだとiPhoneはキーボードを開かない）
        focusForDictation: function (el) {
            try { el.focus(); var n = el.value.length; el.setSelectionRange(n, n); } catch (x) {}
        },
        isBusy: function () { return busy; },
        // 聞き取りを始める。前のが残っていれば、終わるのを待ってから始める
        listen: function (o) {
            // iPhone の2回目から：前の Safari の聞き取りがまだ終わっていなくても、ここで録音方式へ切り替える
            if (AUTO_REC && ios && iosUsed && wOk && !useW) {
                var prev = owner; owner = null; pending = null; busy = false;
                clearTimeout(wd); clearTimeout(nr);
                var oldR = R; R = null;
                try { oldR && oldR.abort(); } catch (x) {}        // マイクを手放させる（つかんだままだと録音に音が来ない）
                useW = true;
                NNWhisper.prepare().catch(function () {});
                if (prev && prev.onEnd) prev.onEnd();
            }
            if (useW) {                           // 録音中にもう一度押されたら、録音をやめて文字にする
                if (busy) { NNWhisper.stop(); return; }
                begin(o); return;
            }
            if (!Rec) return;
            if (!busy) { begin(o); return; }
            var old = owner; owner = null;
            if (ios) {                           // iPhone：前のは止めずに放っておき、新しい係ですぐ始める
                if (old && old.onEnd) old.onEnd();
                pending = null; busy = false; begin(o);
                return;
            }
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
            if (useW) { owner = null; NNWhisper.stop(); busy = false; if (o && o.onEnd) o.onEnd(); return; }   // 画面を閉じた：結果は捨てる
            if (ios) { owner = null; if (o && o.onEnd) o.onEnd(); return; }   // iPhone：止めずに、受け取りだけやめる
            try { R.stop(); } catch (x) {}
            setTimeout(function () {
                if (!busy || owner !== o) return;
                try { R.abort(); } catch (x) {}
                setTimeout(function () { if (busy && owner === o) { R = null; finish(); } }, 1000);
            }, 1500);
        }
    };
})();
