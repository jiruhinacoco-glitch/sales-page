// 依頼に写真を添える（修理相談・調査依頼）
// メールの宛先リンク（mailto）では写真を付けられないので、写真があるときはスマホの「共有」からメールへ写真ごと渡す。
// 写真は選んだ時点で小さくしておく（共有はボタンを押した瞬間にしか呼べないため、あとから縮める時間がない）。
(function () {
    var MAXPX = 1600;
    var boxes = {};

    function shrink(file) {
        return new Promise(function (ok) {
            var url = URL.createObjectURL(file);
            var img = new Image();
            img.onload = function () {
                var w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, MAXPX / Math.max(w, h));
                var c = document.createElement('canvas');
                c.width = Math.round(w * k); c.height = Math.round(h * k);
                c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
                URL.revokeObjectURL(url);
                c.toBlob(function (b) {
                    if (!b) { ok(file); return; }
                    ok(new File([b], 'photo_' + Date.now() + '_' + Math.floor(Math.random() * 1000) + '.jpg', { type: 'image/jpeg' }));
                }, 'image/jpeg', 0.8);
            };
            img.onerror = function () { URL.revokeObjectURL(url); ok(file); };
            img.src = url;
        });
    }

    function render(id) {
        var b = boxes[id];
        b.thumbs.innerHTML = '';
        b.files.forEach(function (f, i) {
            var t = document.createElement('div');
            t.className = 'ph-thumb';
            var im = document.createElement('img');
            im.src = URL.createObjectURL(f);
            im.onload = function () { URL.revokeObjectURL(im.src); };
            var x = document.createElement('button');
            x.type = 'button'; x.className = 'ph-del'; x.textContent = '×';
            x.onclick = function () { b.files.splice(i, 1); render(id); };
            t.appendChild(im); t.appendChild(x);
            b.thumbs.appendChild(t);
        });
        b.btn.textContent = b.files.length ? '写真を足す（いま' + b.files.length + '枚）' : '写真を撮る・選ぶ';
    }

    window.NNPhoto = {
        // 写真の欄を作る
        mount: function (id) {
            var el = document.getElementById(id);
            if (!el || boxes[id]) return;
            var inp = document.createElement('input');
            inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = true; inp.style.display = 'none';
            var btn = document.createElement('button');
            btn.type = 'button'; btn.className = 'ph-btn';
            var thumbs = document.createElement('div');
            thumbs.className = 'ph-thumbs';
            el.appendChild(btn); el.appendChild(inp); el.appendChild(thumbs);
            boxes[id] = { files: [], btn: btn, thumbs: thumbs };
            btn.onclick = function () { inp.click(); };
            inp.onchange = function () {
                var fs = [].slice.call(inp.files || []);
                inp.value = '';
                if (!fs.length) return;
                btn.textContent = '写真を準備しています…';
                Promise.all(fs.map(shrink)).then(function (out) {
                    boxes[id].files = boxes[id].files.concat(out).slice(0, 10);
                    render(id);
                });
            };
            render(id);
        },
        clear: function (id) { if (boxes[id]) { boxes[id].files = []; render(id); } },
        count: function (id) { return boxes[id] ? boxes[id].files.length : 0; },
        // 送る：写真があれば共有から（宛先はコピーしておく）。無ければいつものメール
        send: function (id, subject, body) {
            var fs = boxes[id] ? boxes[id].files : [];
            var mail = 'mailto:' + email + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
            if (!fs.length) { nnOpenMail(email, subject, body); return true; }
            if (navigator.canShare && navigator.share && navigator.canShare({ files: fs })) {
                try { navigator.clipboard && navigator.clipboard.writeText(email); } catch (e) {}
                navigator.share({ files: fs, title: subject, text: (window.nnStaffBody ? nnStaffBody(body) : body) }).catch(function () {});
                return true;
            }
            // 写真を共有できないブラウザ（パソコンなど）：いつものメールを開き、写真は手で添付してもらう
            alert('このブラウザでは写真を自動で付けられません。開いたメールに写真を添付してください。');
            window.location.href = mail;
            return true;
        }
    };
})();
