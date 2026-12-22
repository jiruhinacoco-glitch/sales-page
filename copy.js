/* 依頼の送り方：メールアプリで開く／コピーして貼り付ける
   会社のメールをブラウザ（Webメール）で使っていて、スマホのメールアプリが使えないお客さま向け。
   ・ふだんはメールアプリを開き、画面の下に「メールが開かないときはコピー」の案内を数秒出す。
   ・コピーを一度選んだ端末は、次からコピーの画面を先に出す（その画面からメールアプリにも戻せる）。 */
(function () {
    'use strict';
    var KEY = 'nnSendMode';
    function mode() { try { return localStorage.getItem(KEY) || ''; } catch (x) { return ''; } }   // ''＝まだ選んでいない
    function setMode(m) { try { localStorage.setItem(KEY, m); } catch (x) {} }

    var st = document.createElement('style');
    st.textContent =
        '.nn-cp-back{position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:100000;display:flex;align-items:center;justify-content:center;}' +
        '.nn-cp{background:#20242c;color:#fff;border:1px solid #4a5160;border-radius:10px;width:94%;max-width:420px;max-height:92%;overflow-y:auto;padding:14px;box-sizing:border-box;text-align:left;font-size:13px;}' +
        '.nn-cp h3{margin:0 0 4px;font-size:16px;}' +
        '.nn-cp p{margin:0 0 10px;color:#c9ced6;font-size:12px;line-height:1.5;}' +
        '.nn-cp-step{border:1px solid #4a5160;border-radius:8px;padding:8px;margin-bottom:8px;}' +
        '.nn-cp-lab{font-size:11px;font-weight:bold;color:#ffd166;margin-bottom:4px;}' +
        '.nn-cp-val{background:#14171c;border-radius:6px;padding:6px 8px;font-size:12px;line-height:1.5;white-space:pre-wrap;word-break:break-all;max-height:200px;overflow-y:auto;margin-bottom:6px;}' +
        '.nn-cp button{font:inherit;font-weight:bold;border-radius:8px;border:0;padding:11px 8px;width:100%;cursor:pointer;}' +
        '.nn-cp-btn{background:#3a9456;color:#fff;font-size:14px;}' +
        '.nn-cp-btn.done{background:#2b5f3b;}' +
        '.nn-cp-row{display:flex;gap:8px;margin-top:4px;}' +
        '.nn-cp-sub{background:transparent;color:#fff;border:1px solid #8a92a0 !important;}' +
        '.nn-cp-toast{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:100000;background:#20242c;color:#fff;border:1px solid #f0b429;border-radius:10px;padding:10px 12px;width:92%;max-width:400px;box-sizing:border-box;font-size:12px;display:flex;align-items:center;gap:8px;box-shadow:0 4px 16px rgba(0,0,0,.5);}' +
        '.nn-cp-toast button{font:inherit;font-weight:bold;background:#f0b429;color:#1a1d22;border:0;border-radius:6px;padding:8px 10px;white-space:nowrap;cursor:pointer;}';
    (document.head || document.documentElement).appendChild(st);

    function copyText(t) {
        t = String(t).replace(/\r\n/g, '\n');
        function old() {
            var ta = document.createElement('textarea');
            ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;left:0;top:0;opacity:0;';
            document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, t.length);
            var ok = false; try { ok = document.execCommand('copy'); } catch (x) {}
            ta.remove(); return ok;
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
            return navigator.clipboard.writeText(t).then(function () { return true; }, function () { return old(); });
        }
        return Promise.resolve(old());
    }

    function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

    function showCopy(to, subject, body) {
        closeAll();
        var back = el('div', 'nn-cp-back'), box = el('div', 'nn-cp');
        box.appendChild(el('h3', '', 'コピーして、メールに貼り付け'));
        box.appendChild(el('p', '', 'いつもお使いのメール（Webメールなど）で新規メールを開き、下の内容を貼り付けて送信してください。本文は宛名・あいさつ文から入っています。'));
        function step(label, val, btnText) {
            var s = el('div', 'nn-cp-step');
            s.appendChild(el('div', 'nn-cp-lab', label));
            s.appendChild(el('div', 'nn-cp-val', String(val).replace(/\r\n/g, '\n').replace(/\n+$/, '')));
            var b = el('button', 'nn-cp-btn', btnText);
            b.onclick = function () {
                copyText(val).then(function (ok) {
                    b.textContent = ok ? '✓ コピーしました（メールに貼り付けてください）' : 'コピーできませんでした。上の文字を長押ししてコピーしてください';
                    if (ok) b.classList.add('done');
                });
            };
            s.appendChild(b); box.appendChild(s);
        }
        step('① 本文（全文）', body, '本文を全文コピー');
        step('② 宛先', to, '宛先をコピー');
        step('③ 件名', subject, '件名をコピー');
        var row = el('div', 'nn-cp-row');
        var m = el('button', 'nn-cp-sub', 'メールアプリで開く');
        m.onclick = function () { setMode('mail'); closeAll(); go(to, subject, body); };
        var c = el('button', 'nn-cp-sub', '閉じる');
        c.onclick = closeAll;
        row.appendChild(m); row.appendChild(c); box.appendChild(row);
        back.appendChild(box);
        back.addEventListener('click', function (e) { if (e.target === back) closeAll(); });
        document.body.appendChild(back);
    }

    function showChoose(to, subject, body) {
        closeAll();
        var back = el('div', 'nn-cp-back'), box = el('div', 'nn-cp');
        box.appendChild(el('h3', '', '送り方を選んでください'));
        box.appendChild(el('p', '', '次からは、選んだ方法で進みます（あとで変えられます）。'));
        var a = el('button', 'nn-cp-btn', 'メールアプリで送る');
        a.onclick = function () { setMode('mail'); closeAll(); go(to, subject, body); };
        box.appendChild(a);
        box.appendChild(el('p', '', 'スマホのメールアプリで会社のメールを使っている方'));
        var b = el('button', 'nn-cp-btn', 'コピーして、メールに貼り付ける');
        b.style.background = '#f0b429'; b.style.color = '#1a1d22';
        b.onclick = function () { setMode('copy'); showCopy(to, subject, body); };
        box.appendChild(b);
        box.appendChild(el('p', '', '会社のメールをブラウザ（Webメール）で使っている方'));
        var c = el('button', 'nn-cp-sub', '戻る'); c.onclick = closeAll;
        box.appendChild(c);
        back.appendChild(box);
        document.body.appendChild(back);
    }

    var toastT = null;
    function showToast(to, subject, body) {
        var t = el('div', 'nn-cp-toast');
        t.appendChild(el('span', '', 'メールが開かない・会社のメールがブラウザのときは'));
        var b = el('button', '', 'コピーで送る');
        b.onclick = function () { setMode('copy'); showCopy(to, subject, body); };
        t.appendChild(b);
        document.body.appendChild(t);
        clearTimeout(toastT);
        toastT = setTimeout(function () { t.remove(); }, 20000);
    }
    function closeAll() {
        clearTimeout(toastT);
        Array.prototype.forEach.call(document.querySelectorAll('.nn-cp-back,.nn-cp-toast'), function (e) { e.remove(); });
    }
    function go(to, subject, body) {
        window.location.href = 'mailto:' + to + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
    }

    // 依頼を送る入口。どの依頼ボタンもここを通る
    window.nnOpenMail = function (to, subject, body) {
        closeAll();
        var m = mode();
        if (m === 'copy') { showCopy(to, subject, body); return; }
        if (m === 'mail') { showToast(to, subject, body); go(to, subject, body); return; }
        showChoose(to, subject, body);   // はじめての端末：送り方を選んでもらう（次からは選んだ方法で進む）
    };
})();
