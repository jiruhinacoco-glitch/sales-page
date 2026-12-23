var u = 'k-sano';
var d = 'nasta.co.jp';
var email = u + '@' + d;
// ---------- 担当者の切り替え（スプレッドシートの 担当者・会社TEL・アドレス を受け取る） ----------
// 宛先のアドレス
window.__setStaffMail = function (m) {
    m = String(m || '').trim();
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m)) email = m;
};
// 在庫確認の電話番号
window.__setStaffTel = function (t) {
    t = String(t || '').trim();
    var num = t.replace(/[^0-9+]/g, '');
    if (num.length < 9) return;
    var dlg = document.getElementById('callDialog');
    if (!dlg) return;
    var a = dlg.querySelector('a[href^="tel:"]');
    if (a) a.setAttribute('href', 'tel:' + num);
    Array.prototype.forEach.call(dlg.querySelectorAll('div'), function (d) {
        if (!d.children.length && /^Tel[:：]/.test(d.textContent)) d.textContent = 'Tel:' + t;
    });
};
// ショートメッセージの宛先（担当者の携帯番号。スプレッドシートの「携帯」列）
var staffSms = '';
window.__setStaffSms = function (t) {
    var num = String(t || '').replace(/[^0-9+]/g, '');
    if (num.length >= 10) staffSms = num;
};
window.nnSmsTo = function () { return staffSms; };
// メール本文の宛名（「〇〇様」）。担当者の名字に差し替える
var staffSei = '';
window.__setStaffName = function (n) {
    var s = String(n || '').trim().split(/[\s　]+/)[0];
    if (s) staffSei = s;
};
window.nnStaffBody = function (b) {
    return staffSei ? String(b).replace(/佐野様/g, staffSei + '様') : b;
};
window.onload = function() {
    var el = document.getElementById('emailDisplay');
    if (el) {
        var u2 = el.getAttribute('data-u');
        var d2 = el.getAttribute('data-d');
        el.textContent = u2 + '\u0040' + d2;
    }
};
var templates = {
    '見積依頼': {
        subject: '■見積依頼',
        body: '株式会社ナスタ\r\n札幌支店\r\n佐野様\r\n\r\nお世話になっております。\r\n以下の内容で見積をお願いします。\r\n\r\n・物件名：\r\n・依頼先様：\r\n\r\n・製品1：\r\n・数量：\r\n\r\n・製品2：\r\n・数量：\r\n\r\n・製品3：\r\n・数量：\r\n\r\n・希望納期：\r\n・相談/質問事項：\r\n\r\nよろしくお願い致します。\r\n\r\n'
    },
    '提案資料依頼': {
        subject: '■BA提案資料依頼',
        body: '株式会社ナスタ\r\n札幌支店\r\n佐野様\r\n\r\nお世話になっております。\r\n以下の内容でBA提案資料をお願いします。\r\n\r\n・物件名：\r\n・依頼先様：\r\n\r\n・品番：\r\n(指定ない場合は写真確認の上こちらで選定致します)\r\n\r\n・希望納期：\r\n・相談/質問事項：\r\n\r\nよろしくお願い致します。\r\n\r\n'
    },
    '調査依頼': {
        subject: '■調査依頼',
        body: '株式会社ナスタ\r\n札幌支店\r\n佐野様\r\n\r\nお世話になっております。\r\n以下日程候補で現地調査を依頼致します。\r\n返信の程お願い致します。\r\n\r\n・物件名：\r\n・物件住所：\r\n\r\n・日程候補①：\r\n・日程候補②：\r\n・日程候補③：\r\n\r\n・調査後提出予定書類：\r\n・相談/質問事項：\r\n\r\nよろしくお願い致します。\r\n\r\n'
    },
    '打合せ依頼': {
        subject: '■打合せ依頼',
        body: '株式会社ナスタ\r\n札幌支店\r\n佐野様\r\n\r\nお世話になっております。\r\n以下日程候補で打合せを依頼致します。\r\n返信の程お願い致します。\r\n\r\n・物件名：\r\n・内容：\r\n\r\n・日程候補①：\r\n・日程候補②：\r\n・日程候補③：\r\n\r\n・相談/質問事項：\r\n\r\nよろしくお願い致します。\r\n\r\n'
    },
    'その他資料依頼': {
        subject: '■資料依頼',
        body: '株式会社ナスタ\r\n札幌支店\r\n佐野様\r\n\r\nお世話になっております。\r\n以下資料をお送りいただきますようお願い致します。\r\n\r\n・資料名：\r\n\r\n・相談/質問事項：\r\n\r\nよろしくお願い致します。\r\n\r\n'
    }
};
function sendMail(type) {
    var tmpl = templates[type] || { subject: type, body: '' };
    nnOpenMail(email, tmpl.subject, tmpl.body);
}
