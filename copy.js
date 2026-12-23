/* 依頼の送り方
   nnOpenMail：メールアプリを開く（どの依頼ボタンもここを通る）
   nnOpenSms ：ショートメッセージの画面を本文入りで開く
   nnCopy    ：本文をコピーする（会社のメールをブラウザ＝Webメールで使っていて、メールアプリが使えないお客さま向け） */
(function () {
    'use strict';
    // 宛名を、スプレッドシートの担当者に合わせる（mail.js の nnStaffBody）
    function staff(body) { return window.nnStaffBody ? window.nnStaffBody(body) : body; }

    function copyText(t) {
        t = String(t).replace(/\r\n/g, '\n');
        function old() {                       // 古いブラウザ用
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

    window.nnOpenMail = function (to, subject, body) {
        window.location.href = 'mailto:' + to + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(staff(body));
    };
    // ショートメッセージ（SMS）の画面を、本文入りで開く。宛先はスプレッドシートの「携帯」列（無ければ空欄で開き、送る人が選ぶ）
    window.nnOpenSms = function (text) {
        var to = window.nnSmsTo ? window.nnSmsTo() : '';
        var ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        window.location.href = 'sms:' + to + (ios ? '&' : '?') + 'body=' + encodeURIComponent(staff(text));   // iPhone は &body、Android は ?body
    };
    // できたら true を返す
    window.nnCopy = function (body) { return copyText(staff(body)); };
})();
