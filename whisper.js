// iPhone 用の音声入力：録音して、端末の中で文字にする（Whisper）
// iPhone の Safari の聞き取りの仕組み（webkitSpeechRecognition）は、2回目以降に文字にならない不具合がある（WebKit 321436）。
// 録音（getUserMedia）はこの不具合と関係なく毎回動くので、録った音を端末の中の Whisper で文字にする。
// 外のサービス・アカウント・料金は要らない。文字起こしの部品は最初の1回だけ読み込み、あとは端末に残る。
(function () {
    var LIB = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3';
    var MODEL = 'onnx-community/whisper-base';
    var asr = null, loading = null, pct = 0;
    var watchers = [];
    function tell(msg) { watchers.forEach(function (f) { try { f(msg); } catch (e) {} }); }

    // 文字起こしの部品を読み込む（何回呼んでも1回だけ）
    function prepare() {
        if (asr) return Promise.resolve(asr);
        if (loading) return loading;
        var files = {};
        loading = import(LIB).then(function (T) {
            T.env.allowLocalModels = false;
            return T.pipeline('automatic-speech-recognition', MODEL, {
                dtype: 'q8', device: 'wasm',
                progress_callback: function (p) {
                    if (p.status === 'progress' && p.total) {
                        files[p.file] = [p.loaded, p.total];
                        var a = 0, b = 0;
                        for (var k in files) { a += files[k][0]; b += files[k][1]; }
                        pct = Math.floor(a / b * 100);
                        tell('音声の準備中（初回のみ）… ' + pct + '%');
                    }
                }
            });
        }).then(function (p) { asr = p; tell(''); return p; },
                function (e) { loading = null; throw e; });
        return loading;
    }

    // 録音：話し始めてから約1.2秒だまったら自動で止める（最長12秒）
    var rec = null;
    function record(o) {
        if (rec) stop();
        var ctx = new (window.AudioContext || window.webkitAudioContext)();   // 押した瞬間に作る（iPhone の決まり）
        if (ctx.resume) ctx.resume();
        var r = { o: o, ctx: ctx, chunks: [], stream: null, node: null, src: null, done: false, spoke: false, quiet: 0, t0: Date.now(), fl: 1 };
        rec = r;
        prepare().catch(function () {});              // 録っている間に部品の読み込みも進める
        // 見張り：音が3秒届かない／10秒たった、のどちらでも必ず止める（「聞いています」のまま止まらないのを防ぐ）
        r.tm = setInterval(function () {
            if (r.done) { clearInterval(r.tm); return; }
            var t = Date.now() - r.t0;
            if (!r.chunks.length && t > 3500) { r.noAudio = true; stop(); }
            else if (t > 10500) stop();
        }, 500);
        navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } }).then(function (st) {
            if (r.done) { st.getTracks().forEach(function (t) { t.stop(); }); return; }
            r.stream = st;
            r.src = ctx.createMediaStreamSource(st);
            r.node = ctx.createScriptProcessor(4096, 1, 1);
            r.node.onaudioprocess = function (e) {
                if (r.done) return;
                var d = e.inputBuffer.getChannelData(0);
                r.chunks.push(new Float32Array(d));
                var s = 0;
                for (var i = 0; i < d.length; i++) s += d[i] * d[i];
                var rms = Math.sqrt(s / d.length);
                var sec = d.length / ctx.sampleRate;
                // 周りの音の大きさ（いちばん静かなとき）を覚えて、それより十分大きい音を「話している」とみなす
                r.fl = Math.min(rms, r.fl * 1.01 + 0.0001);
                var thr = Math.max(0.015, r.fl * 3);
                if (rms > thr) { r.spoke = true; r.quiet = 0; } else if (r.spoke) r.quiet += sec;
                if ((r.spoke && r.quiet > 1.0) || Date.now() - r.t0 > 10000) stop();
                else if (!r.spoke && Date.now() - r.t0 > 6000) stop();
            };
            r.src.connect(r.node);
            r.node.connect(ctx.destination);
            if (o.onStart) o.onStart();
        }, function (e) {
            r.done = true; rec = null;
            if (o.onError) o.onError(e && e.name === 'NotAllowedError' ? 'not-allowed' : 'audio-capture');
            if (o.onEnd) o.onEnd();
        });
    }

    // 録音をやめて文字にする
    function stop() {
        var r = rec;
        if (!r || r.done) return;
        r.done = true; rec = null; clearInterval(r.tm);
        try { r.node && r.node.disconnect(); r.src && r.src.disconnect(); } catch (e) {}
        if (r.stream) r.stream.getTracks().forEach(function (t) { t.stop(); });
        var o = r.o, rate = r.ctx.sampleRate;
        var n = 0; r.chunks.forEach(function (c) { n += c.length; });
        try { r.ctx.close(); } catch (e) {}
        if (!r.spoke || n < rate * 0.3) {
            if (o.onError) o.onError(r.noAudio ? 'no-audio' : 'no-speech');
            if (o.onEnd) o.onEnd();
            return;
        }
        var all = new Float32Array(n), p = 0;
        r.chunks.forEach(function (c) { all.set(c, p); p += c.length; });
        if (o.onStatus) o.onStatus(asr ? '文字にしています…' : '音声の準備中（初回のみ）… ' + pct + '%');
        var w = function (m) { if (o.onStatus) o.onStatus(m || '文字にしています…'); };
        watchers.push(w);
        to16k(all, rate).then(function (pcm) {
            return prepare().then(function (a) {
                if (o.onStatus) o.onStatus('文字にしています…');
                return a(pcm, { language: 'japanese', task: 'transcribe', chunk_length_s: 30 });
            });
        }).then(function (res) {
            var t = (res && res.text || '').replace(/^\s+|\s+$/g, '');
            if (t && o.onText) o.onText(t, true);
            else if (o.onError) o.onError('no-speech');
        }, function (e) {
            if (o.onError) o.onError('whisper-failed');
        }).then(function () {
            watchers = watchers.filter(function (x) { return x !== w; });
            if (o.onEnd) o.onEnd();
        });
    }

    // 16kHz にそろえる（Whisper の決まり）
    function to16k(data, rate) {
        if (rate === 16000) return Promise.resolve(data);
        var len = Math.ceil(data.length * 16000 / rate);
        var oc = new OfflineAudioContext(1, len, 16000);
        var b = oc.createBuffer(1, data.length, rate);
        b.copyToChannel ? b.copyToChannel(data, 0) : b.getChannelData(0).set(data);
        var s = oc.createBufferSource();
        s.buffer = b; s.connect(oc.destination); s.start();
        return oc.startRendering().then(function (out) { return out.getChannelData(0); });
    }

    window.NNWhisper = {
        ok: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && (window.AudioContext || window.webkitAudioContext)),
        prepare: prepare,
        record: record,
        stop: stop,
        isRecording: function () { return !!rec; },
        watch: function (f) { watchers.push(f); },          // 読み込みの様子を受け取る
        // 試験用：音のデータ（16kHz）を直接文字にする
        _transcribe: function (pcm) { return prepare().then(function (a) { return a(pcm, { language: 'japanese', task: 'transcribe' }); }); }
    };
})();
