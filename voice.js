// 音声で見積依頼：話した言葉から品番の候補を出し、選んだ品番と数量で見積依頼メールを作る
// 使うもの：hinban.js の HINBAN_LIST、mail.js の email
(function () {
    var Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    var listening = false;
    var picked = [];         // 選んだ品番 [{model, qty, haiban}]

    // アルファベットの読み（長いものから先に置き換える）
    var KANA_LETTERS = [
        ['ダブリュー', 'W'], ['エックス', 'X'], ['ジェイ', 'J'], ['ジェー', 'J'], ['エイチ', 'H'], ['エッチ', 'H'],
        ['アール', 'R'], ['ティー', 'T'], ['ディー', 'D'], ['ゼット', 'Z'],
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
        // 数字の読み（「ゼロヨン」→04 など）
        [['ゼロ', '0'], ['レイ', '0'], ['マル', '0'], ['イチ', '1'], ['ヨン', '4'], ['サン', '3'], ['ロク', '6'], ['ナナ', '7'],
         ['ハチ', '8'], ['キュウ', '9'], ['キュー', '9'], ['ニ', '2'], ['ゴ', '5']].forEach(function (p) { s = s.split(p[0]).join(p[1]); });
        return s;
    }
    function normModel(m) {
        return toHankaku(m).toUpperCase().replace(/[（(][^）)]*[）)]/g, '').replace(/[^A-Z0-9]/g, '');
    }

    // 数量（「3台」「2個」など）を読む。無ければ空
    function readQty(text) {
        var re = /(?:台数|数量|個数)\s*(?:は|が|を|:|：|、)?\s*(\d+)|(\d+)\s*(?:台(?!数)|個(?!数)|セット|set|つ|枚|本|戸(?!用)|基)/ig, m, last = '';   // 「2戸用」は製品の中身なので台数にしない
        var t = toHankaku(text);
        while ((m = re.exec(t))) last = m[1] || m[2];                 // 2回目に話した分を使えるよう、最後に言った数を使う
        return last;
    }

    // ---------- 物件名・依頼元・希望納期を、話した内容から欄ごとに取り出す ----------
    // まず「物件名は〜」「依頼元は〜」「納期は〜」の言い方を見て、その後ろを次の区切りまで取る（いちばん確実）。
    // 言い方が無い欄だけ、「〜マンション」「〜建設」「来月末」などの形から探す。
    // 取り出した部分は品番さがしから外す（「第2マンション」の2を台数にしない、社名を製品名と取りちがえない）。
    var NOUKI_RE = /((?:来年|今年|再来年)?\d{1,2}月\d{1,2}日|(?:来年|今年|再来年)?\d{1,2}月(?:末|上旬|中旬|下旬|中|頭|初め|はじめ)|(?:来年|今年|再来年)\d{1,2}月|\d{1,2}月(?=まで|中に|頃|ごろ|くらい|$|\s|[、。,])|\d{1,2}月(末|上旬|中旬|下旬|中|頭|初め|はじめ)|\d{1,2}日|来月(末|上旬|中旬|下旬|中|頭|初め|はじめ)?|今月(末|中)?|再来月|再来週|来週(中|末)?|今週(中|末)?|年内|年明け|年度内|年度末|至急|急ぎ|なるべく早く|できるだけ早く|早めに|早急に)(まで|までに|中に|頃|ごろ|くらい)?/;
    var KEYS = [
        ['bukken', '物件名|物件|現場名|建物名|マンション名|現場'],
        ['irai', '依頼元|依頼先|依頼主|発注元|発注者|元請け|元請|元受け|元受|もとうけ|モトウケ|お客様名|お客様|お客さん|お客|客先|施主|業者名|会社名'],
        ['nouki', '希望納期|納期|納品希望日|納品希望|納品日|希望日|納品']
    ];
    var KEY_RE = new RegExp('(' + KEYS.map(function (k) { return k[1]; }).join('|') + ')(?:様|さま|さん)?\\s*(?:は|が|を|って|:|：|=|、|,)?\\s*', 'g');
    function keyKind(w) { for (var i = 0; i < KEYS.length; i++) if (new RegExp('^(?:' + KEYS[i][1] + ')$').test(w)) return KEYS[i][0]; return ''; }
    // 値の終わり：句読点・品番らしい英数字・製品の種類・台数（納期の欄だけは日付で切らない）
    var STOP_RE = /[、。,，．\n]|KS\s*-|台数|数量|個数|ナスタ|NASTA|Nasta|[A-Za-z]{1,5}\s*-?\s*\d|宅配ボックス|宅配BOX|宅配|ポスト|インターホン|ボックス|郵便受|物干|換気|\d+\s*(?:台|個|セット|基|枚|本)/;
    var BLD = 'マンション|ハイツ|アパート|ビル|コーポ|レジデンス|ハウス|ヒルズ|テラス|団地|荘|寮|様邸|邸|新築工事|改修工事|工事';
    var CO_SUF = '建設|工務店|建築|建工|技建|工業|設備|住宅|ホーム|ハウジング|不動産|商事|商会|興業|産業|工房|設計|管理|ビルド|建材|組';
    var CO_HEAD = '株式会社|有限会社|合同会社|\\(株\\)|\\(有\\)|㈱|㈲';
    function tidy(s) {
        return s.replace(/^[\s:：、,は]+/, '')
                .replace(/\s*(?:で(?:お願い(?:します|致します|いたします)?)?|です|でお願いします|さん|様|さま|から|より|の現場|の物件|の|に|ね|よ|宛て?)+\s*$/, '')
                .replace(/\s+/g, ' ').trim();
    }
    function parseFields(text) {
        var t = toHankaku(text).replace(/（/g, '(').replace(/）/g, ')');
        var r = { bukken: '', irai: '', nouki: '', rest: t };
        var hits = [], m;
        KEY_RE.lastIndex = 0;
        while ((m = KEY_RE.exec(t))) {
            // 「現場」は「現場調査」「現場の写真」など別の意味のときは見ない
            if (m[1] === '現場' && /^(?:調査|写真|確認|で|に|を|の)/.test(t.slice(m.index + m[0].length))) continue;
            hits.push({ kind: keyKind(m[1]), s: m.index, v: m.index + m[0].length });
        }
        var cut = [];   // 品番さがしから外す範囲
        hits.forEach(function (h, i) {
            var end = i + 1 < hits.length ? hits[i + 1].s : t.length;
            var val = t.slice(h.v, end);
            var sm = val.match(STOP_RE);
            if (sm && sm.index > 0) val = val.slice(0, sm.index);
            else if (sm && sm.index === 0) val = '';
            if (h.kind !== 'nouki') {                       // 物件名・依頼元のあとに続けて言った納期は切る
                var nm = val.match(NOUKI_RE);
                if (nm && nm.index > 0) val = val.slice(0, nm.index);
            }
            if (h.kind === 'irai') {                        // 社名のあとに続けて言ったもの（「〇〇建設 インターホン」）は切る
                var sp = val.trim().search(/\s/);
                if (sp >= 2) val = val.trim().slice(0, sp);
            }
            if (h.kind === 'bukken') {                      // 「〇〇マンション山田建設」：建物名の後ろが社名なら切る
                var bm = val.match(new RegExp('^(.*?(?:' + BLD + '))(.*)$'));
                if (bm && new RegExp('(?:' + CO_SUF + ')|^(?:' + CO_HEAD + ')').test(bm[2])) val = bm[1];
            }
            if (h.kind === 'nouki') {
                var nk = val.match(NOUKI_RE);
                if (nk) val = val.slice(0, nk.index + nk[0].length);
            }
            cut.push([h.s, h.v + val.length]);             // 言い方＋値を、品番さがしから外す
            val = h.kind === 'nouki' ? val.replace(/^[\s:：、,は]+/, '').replace(/\s*(?:でお願い(?:します|致します|いたします)?|です)$/, '').replace(/([^ま])で$/, '$1').trim() : tidy(val);   // 納期は「まで」を残す
            if (val && !r[h.kind]) r[h.kind] = val;
        });
        // 言い方が無かった欄は、形から探す
        var rest = t;
        cut.sort(function (a, b) { return b[0] - a[0]; }).forEach(function (c) { rest = rest.slice(0, c[0]) + ' ' + rest.slice(c[1]); });
        if (!r.nouki) {
            m = rest.match(NOUKI_RE);
            if (m) { r.nouki = m[0]; rest = rest.replace(m[0], ' '); }
        }
        if (!r.bukken) {
            m = rest.match(new RegExp('([^\\s、。,をはがでにのとへも]{1,20}?(?:' + BLD + '))'));
            if (m && !/^(?:宅配|ナスタ)/.test(m[1])) { r.bukken = tidy(m[1]); rest = rest.replace(m[1], ' '); }
        }
        if (!r.irai) {
            m = rest.match(new RegExp('(?:' + CO_HEAD + ')\\s*[^\\s、。,をはがでにのと]{1,15}|[^\\s、。,をはがでにのと]{1,15}?(?:' + CO_SUF + ')(?![A-Za-z0-9])'));
            if (m) { r.irai = tidy(m[0]); rest = rest.replace(m[0], ' '); }
        }
        // 台数の言い方（「台数3台」「数量は3」「3台」）は、品番の数字とまちがえないよう品番さがしから外す（台数は readQty が全体から読む）
        rest = rest.replace(/(?:台数|数量|個数)\s*(?:は|が|を|:|：|、)?\s*\d+\s*(?:台|個|セット|基|つ)?|\d+\s*(?:台(?!数)|個(?!数)|セット|基)(?![A-Za-z0-9])/g, ' ');
        r.rest = rest.replace(/[\s、。,，]+/g, ' ').trim();
        return r;
    }
    function readNouki(text) { return parseFields(text).nouki; }
    function readBukken(text) { return parseFields(text).bukken; }
    function readIrai(text) { return parseFields(text).irai; }

    // 製品名を、話した言葉と比べる単語に分ける（3文字以上）
    var NAME_WORDS = {};
    function nameWords(name) {
        if (NAME_WORDS[name]) return NAME_WORDS[name];
        // 「プチ宅unit」は「プチ宅」「ユニット」の2語として扱う（「プチ宅ユニット」「プチ宅」のどちらで言っても合う）
        var w = toHankaku(name).toUpperCase().replace(/UNIT/g, ' ユニット ').split(/[\s／/（）()・、,：:｜×]+/).filter(function (x) {
            if (/^[A-Z]{4,}$/.test(x)) return true;              // LIGHT・STANDARD などのブランド名
            if (x === 'D-ALL') return true;                      // シリーズ名（記号入りなので個別に通す）
            return x.length >= 2 && !/[0-9×]/.test(x) && !/^[A-Z.-]+$/.test(x);
        });
        NAME_WORDS[name] = w;
        return w;
    }

    // 候補を探す。点数の高い順に最大8件
    // HINBAN_LIST の1行：[具体品番, 製品名, 種類, 廃番なら1, 製品ページ, 親の品番]
    // 色の言い方 → 品番の末尾の記号
    // [話した言い方, 品番の末尾の記号, 製品名に入っている色の名前]
    var COLORS = [['ブラック', ['BK'], 'ブラック'], ['クロ', ['BK'], 'ブラック'], ['黒', ['BK'], 'ブラック'], ['ホワイト', ['W', 'WH', 'MWH'], 'ホワイト'],
                  ['シロ', ['W', 'WH'], 'ホワイト'], ['白', ['W', 'WH'], 'ホワイト'], ['シルバー', ['SV'], 'シルバー'], ['ステンレス', ['S', 'ST'], 'ステンレス'],
                  ['ダークブロンズ', ['DB'], 'ダークブロンズ'], ['ブロンズ', ['DB', 'BR'], 'ブロンズ'], ['グレー', ['G', 'GS', 'LG', 'MLG', 'SG', 'CG'], 'グレー'],
                  ['ブラウン', ['BR'], 'ブラウン'], ['ガンメタ', ['GK'], 'ガンメタ'], ['レッド', ['RD'], 'レッド'], ['アカ', ['RD'], 'レッド']];
    var COLOR_NAMES = ['ブラック', 'ホワイト', 'シルバー', 'ステンレス', 'ブロンズ', 'グレー', 'ブラウン', 'ガンメタ', 'レッド'];
    // 品番の頭から何文字が、話した言葉の中にそのまま入っているか（KSを省いた言い方も見る）
    function prefixLen(key, flat) {
        for (var n = key.length; n >= 7; n--) if (flat.indexOf(key.slice(0, n)) >= 0) return n;
        var s = key.replace(/^KS/, '');
        for (var m = s.length; m >= 5; m--) if (flat.indexOf(s.slice(0, m)) >= 0) return m + 2;
        return 0;
    }
    var OPTW = {};
    function optWords(name) {
        if (OPTW[name]) return OPTW[name];
        var i = name.indexOf('｜');
        var w = i < 0 ? [] : toHankaku(toKatakana(name.slice(i + 1))).toUpperCase().replace(/※/g, '')
            .split(/[\s　×（）()、,・／/]+/).filter(function (x) { return x.length >= 2 && x !== 'タイプ'; });
        OPTW[name] = w;
        return w;
    }
    var BASEKEY = {};
    function baseKeys(row) {
        var b = row[5] || '';
        if (BASEKEY[b]) return BASEKEY[b];
        var ks = b.split(/[／\/]/).map(normModel).filter(function (k) { return k.length >= 4; });
        BASEKEY[b] = ks;
        return ks;
    }
    function findCandidates(text) {
        var nk = readNouki(text);
        if (nk) text = toHankaku(text).replace(nk, ' ');   // 日付の数字を品番とまちがえないように
        var sp = normSpeech(text);
        var flat = sp.replace(/[^A-Z0-9]/g, '');
        var nums = (flat.match(/\d{2,}/g) || []);
        var raw = toHankaku(toKatakana(text)).toUpperCase().replace(/UNIT/g, 'ユニット');
        // 言い方のちがい（カタカナのブランド名、送りがな など）をそろえる
        [['ナスタボックス', '宅配ボックス'], ['ライト', 'LIGHT'], ['スタンダード', 'STANDARD'], ['プラス', 'PLUS'],
         ['ディーオール', 'D-ALL'], ['ディオール', 'D-ALL'], ['Dオール', 'D-ALL'], ['DALL', 'D-ALL'], ['インターホン通', 'インターホン INTERPHONE'], ['インターホンツー', 'インターホン INTERPHONE'], ['インターホン2', 'インターホン INTERPHONE'], ['ナスタ', 'NASTA '], ['物干シ', '物干'], ['モノホシ', '物干'], ['インターフォン', 'インターホン']].forEach(function (p) { raw = raw.split(p[0]).join(p[1]); });
        if (raw.indexOf('物干') >= 0) raw += ' 物干';
        var out = [];
        HINBAN_LIST.forEach(function (row, idx) {
            var key = normModel(row[0]);
            var short = key.replace(/^KS/, '');
            var score = 0, bk = 0, pl = 0, whole = false, lt = false;
            baseKeys(row).forEach(function (b) {             // 親の品番（KS-TL04R など）を言った
                var bs = b.replace(/^KS/, '');
                if (flat.indexOf(b) >= 0) bk = Math.max(bk, b.length);
                else if (bs.length >= 3 && flat.indexOf(bs) >= 0) bk = Math.max(bk, bs.length);
            });
            if (key && flat.indexOf(key) >= 0) {
                score = 120 + key.length * 3; whole = true;  // 具体品番がまるごと聞き取れた（長く合ったものほど先に：2L-S を 2L より上に）
            } else if (short.length >= 3 && flat.indexOf(short) >= 0) {
                score = 110 + short.length * 3; whole = true;  // 「KS-」を省いて言った
            } else if ((pl = prefixLen(key, flat)) >= 7) {
                score = 85 + pl;                             // 品番の頭の部分（KS-MB4002PY など）を言った → 頭が長く合うものほど先に
            } else if (bk) {
                score = 80 + bk;                             // 親の品番を言った → その下の具体品番を並べる
            } else {
                var main = (short.match(/\d{2,}/) || [''])[0];  // 品番の中の主な数字（301 など）
                if (main && nums.some(function (n) { return n.indexOf(main) >= 0; })) {
                    score = 50;
                    var letters = short.match(/^[A-Z]+/);
                    if (letters && flat.indexOf(letters[0]) >= 0) { score += 20; lt = true; }  // MB・TL など
                }
            }
            // 製品名の単語（床下換気口・宅配ボックス など）が話した中にあれば
            var nameHit = 0;
            nameWords(row[1] || '').forEach(function (w) {          // 合った言葉の数だけ点を足す
                if (raw.indexOf(toKatakana(w)) >= 0) nameHit += w.length;
                else if (w.indexOf('物干') >= 0 && raw.indexOf('物干') >= 0) nameHit += 2;
            });
            if (nameHit) score += (score ? 10 : 20 + nameHit);
            if (score > 0 && row[2] && raw.indexOf(row[2]) >= 0) score += 5;     // 種類（ポスト・換気口）も言っていれば
            if (score > 0) {
                var nm = toKatakana(row[1] || '');
                var said = {};
                COLORS.forEach(function (c) { if (raw.indexOf(c[0]) >= 0) said[c[2]] = 1; });
                var saidN = Object.keys(said).length, hitN = 0;
                Object.keys(said).forEach(function (c) { if (nm.indexOf(c) >= 0) hitN++; });
                if (saidN && hitN) {
                    score += 10 * hitN;                                         // 言った色が製品名（色の中身）に入っている
                    var other = COLOR_NAMES.some(function (c) { return !said[c] && nm.indexOf(c) >= 0 && !(c === 'ブロンズ' && said['ダークブロンズ']); });
                    if (!other && hitN === saidN) score += 4;                    // 言っていない色が混ざっていない（親機ブラック×子機ブラック など）
                }
                // 選んだ中身（「｜」の後ろ：戸数・錠・色・左右・サイズなど）の言葉を、話していればその数だけ先に。
                // 話していない中身が付いているものは少し後ろに（何も言わなければ、中身の少ない基本の品番が先）
                optWords(row[1] || '').forEach(function (w) {
                    if (raw.indexOf(w) >= 0) { score += 6 + Math.min(w.length, 6); return; }
                    // 「親機ブラック」のように色が付いた中身：言った色が入っていれば合ったとみなす
                    if (COLOR_NAMES.some(function (c) { return said[c] && w.indexOf(c) >= 0 && w.replace(c, "").length <= 2; })) { score += 6 + Math.min(w.length, 6); return; }
                    for (var n = w.length - 1; n >= 4; n--) {                      // 「静音大型ダイヤル錠」を「ダイヤル錠」と短く言った
                        var tail = w.slice(-n);
                        if (COLOR_NAMES.some(function (c) { return tail.indexOf(c) >= 0 || c.indexOf(tail) >= 0; })) break;  // 色は後ろだけでは合わせない
                        if (raw.indexOf(tail) >= 0) { score += 5; return; }
                    }
                    if (!whole) score -= 1;                                     // 品番を丸ごと言ったときは、中身の言葉が無くても引かない
                });
                var ko = raw.match(/(\d+)\s*戸/);                                // 「2戸」と言えば「2戸用」に
                if (ko && nm.indexOf(ko[1] + '戸用') >= 0 && raw.indexOf(ko[1] + '戸用') < 0) score += 8;
            }
            if (score > 0) COLORS.forEach(function (c) {                        // 色の記号を除いた品番をそのまま言っていれば、その色を一番上に
                if (raw.indexOf(c[0]) < 0) return;
                if (!c[1].some(function (s) { return new RegExp('-' + s + '$').test(row[0]); })) return;
                var noColor = normModel(row[0].replace(/-[A-Z]+$/, ''));         // 色の記号を除いた品番を、そのまま言っていれば
                var nc = noColor.replace(/^KS/, '');
                if (flat.indexOf(noColor) >= 0 || (nc.length >= 3 && flat.indexOf(nc) >= 0)) score = Math.max(score, 125 + noColor.length * 3);
            });
            if (score > 0) {
                if (!row[3]) score += 8;                     // 販売中のものを先に
                // strong：品番そのもの（丸ごと・頭の部分・親の品番・英字＋数字）を言った
                out.push({ model: row[0], name: row[1] || row[2] || '', haiban: row[3], url: row[4], score: score, idx: idx, nh: nameHit,
                           strong: !!(whole || pl >= 7 || bk || lt) });
            }
        });
        out.sort(function (a, b) { return b.score - a.score || a.idx - b.idx; });
        // 上位10件はそのまま。それより下は、いちばん上の候補に近い点数のものだけ残す（関係の薄い品番を並べない）
        var top = out.length ? out[0].score : 0;
        var topStrong = out.length && out[0].strong;   // 品番そのものを言ったとき：同じ品番の色・戸数ちがいは全部残す
        // 製品名の言葉で探したとき：言った言葉の一部にしか合わないもの（「プチ宅ユニット」に対する「門柱ユニット」など）は出さない
        var topNh = 0; out.slice(0, 10).forEach(function (c) { if (c.nh > topNh) topNh = c.nh; });
        out = out.filter(function (c, i) { return i < 10 || (topStrong && c.strong) || (c.score >= top - 15 && (c.strong || c.nh >= topNh * 0.7)); });
        out = out.slice(0, 300);              // 候補の枠の中でスクロールして見られる（見えるのは2列×5段）
        // 一覧に無い品番らしい文字（英字2つ以上＋数字）も候補にする
        var rawModels = sp.replace(/[^A-Z0-9-]/g, ' ').match(/[A-Z]{2,}[A-Z0-9-]*\d[A-Z0-9-]*/g) || [];
        rawModels.forEach(function (r) {
            var k = r.replace(/-/g, '');
            var known = HINBAN_LIST.some(function (row) { return normModel(row[0]).indexOf(k) >= 0; });
            if (!known && !out.some(function (o) { return o.model === r; })) {
                out.push({ model: r, name: '一覧にない品番', haiban: 0, score: 1, idx: 99999, strong: true });
            }
        });
        // 質問・要望の話し方（「どれがよいですか」「枠に合う」など）で、品番そのものを言っていないときは候補を出さない。
        // 数字（450など）や「ポスト」だけで合いそうにない品番を出すと、まちがって選ばれてトラブルのもとになるため
        if (isSoudan(text) && !out.some(function (o) { return o.strong; })) return [];
        return out;
    }
    function isSoudan(text) {
        return /どれ|どの|ですか|ますか|でしょう|[?？]|おすすめ|オススメ|お勧め|教えて|探して|知りたい|相談|合う|合わせ|収ま|納ま|枠|高さ|奥行|寸法|ミリ|mm|ｍｍ/i.test(text) || /幅\s*[0-9０-９]/.test(text);
    }

    function $(id) { return document.getElementById(id); }
    // 候補ボタンの2行目：選んだ中身（戸数・錠・色など。「｜」の後ろ）があればそれを、無ければ製品名を出す
    function shortName(n) {
        var i = n.indexOf('｜');
        var t = i >= 0 ? n.slice(i + 1).replace(/[ 　]+/g, '・') : n;
        return t.length > 18 ? t.slice(0, 18) + '…' : t;
    }

    function setStatus(t, alert) { var s = $('vqStatus'); s.textContent = t; s.classList.toggle('vq-alert', !!alert); }   // alert：赤い枠で目立たせる

    // 物件名・納期の欄は、手で直していなければ話した内容から入れ直す
    function fillField(id, val) {
        var el = $(id);
        if (el.dataset.manual === '1') return;
        if (el.value === val) return;
        el.value = val;
        if (val) { el.classList.remove('vq-filled'); void el.offsetWidth; el.classList.add('vq-filled'); }   // 入ったことが分かるよう一瞬光らせる
    }

    // 候補の枠の右に出す、スクロールの位置の目印（iPhone は標準のスクロールバーが見えないため）
    function updSb() {
        var box = $('vqCands'), tr = $('vqSb'), th = $('vqSbThumb');
        var ch = box.clientHeight, sh = box.scrollHeight;
        if (sh <= ch + 2) { tr.style.display = 'none'; return; }
        tr.style.display = 'block';
        var h = Math.max(28, ch * ch / sh);
        th.style.height = h + 'px';
        th.style.top = (box.scrollTop / (sh - ch)) * (ch - h) + 'px';
    }
    document.addEventListener('DOMContentLoaded', function () { var b = $('vqCands'); if (b) b.addEventListener('scroll', updSb, { passive: true }); });
    var lastPart = '';   // 2回目以降に話した分（追記した部分）
    function renderCandidates() {
        var box = $('vqCands');
        var text = fixHeard($('vqText').value.trim());   // 聞きまちがいの直し（キーボードの音声入力で入った文字にも効かせる。欄の文字は書き換えない）
        var pf = parseFields(text);
        fillField('vqBukken', pf.bukken);
        fillField('vqIrai', pf.irai);
        fillField('vqNouki', pf.nouki);
        var stext = pf.rest;          // 品番さがしは、物件名・依頼元・納期を外した残りで
        // 2回目に話した分があれば、その分の品番を優先して出す（無ければ全体から）
        if (lastPart && text.indexOf(lastPart) >= 0) {
            var lp = parseFields(lastPart).rest;
            if (lp && findCandidates(lp).length) stext = lp;
        }
        box.innerHTML = '';
        updSend();
        if (!text) return;
        var qty = readQty(text);
        // 品番を1つ選んだあとに台数を言った：その品番の台数を合わせる（手で直した台数はそのまま）
        if (qty && picked.length === 1 && !picked[0].manualQty && picked[0].qty !== qty) { picked[0].qty = qty; renderPicked(); }
        var list = stext ? findCandidates(stext) : [];
        box.scrollTop = 0;
        setTimeout(updSb, 0);
        $('vqCandsLabel').textContent = '品番の候補（押すと追加）' + (list.length > 10 ? '　全' + list.length + '件 ▼下へスクロールできます' : '');
        if (!list.length) {
            box.innerHTML = '<div style="font-size:12px; color:#888; grid-column:1 / -1;">' + (isSoudan(stext) ? 'ご要望・ご相談として承ります。' : '品番の候補はありません。') + 'このまま「依頼」を押すと、話した内容をそのままメールに入れます。</div>';
            return;
        }
        // 製品（製品ページ）ごとにまとめて、写真つきのカードで出す。カードを押すと、その製品の品番（色・戸数・錠のちがい）が開く
        var groups = [], byKey = {};
        list.forEach(function (c) {
            var k = c.url || c.model;
            if (!byKey[k]) { byKey[k] = { url: c.url, name: c.name, items: [], strong: false }; groups.push(byKey[k]); }
            byKey[k].items.push(c); if (c.strong) byKey[k].strong = true;
        });
        $('vqCandsLabel').textContent = '製品の候補（押すと品番を選べます）' + (groups.length > 3 ? '　全' + groups.length + '製品 ▼下へスクロール' : '');
        groups.forEach(function (g, gi) {
            var card = document.createElement('div');
            card.className = 'vq-card';
            var head = document.createElement('button');
            head.type = 'button'; head.className = 'vq-card-head';
            var img = imgOfUrl(g.url);
            head.innerHTML = '<span class="vq-card-img"></span><span class="vq-card-txt"><span class="vq-card-name"></span><span class="vq-card-sub"></span></span><span class="vq-card-arrow">▼</span>';
            if (img) {
                var im = document.createElement('img');
                im.alt = ''; im.loading = 'lazy'; im.referrerPolicy = 'no-referrer';
                im.onerror = function () { im.remove(); };
                im.src = img;
                head.querySelector('.vq-card-img').appendChild(im);
            }
            head.querySelector('.vq-card-name').textContent = cardName(g.name) || g.items[0].model;
            var one = g.items.length === 1;
            head.querySelector('.vq-card-sub').textContent = one ? g.items[0].model : g.items[0].model + ' ほか　品番' + g.items.length + '件';
            // 廃番は開かなくても分かるように、赤い「⚠廃番」の印を先頭に付ける（全部廃番／一部廃番で言い分ける）
            var hb = g.items.filter(function (c) { return c.haiban; }).length;
            if (hb) {
                var all = hb === g.items.length;
                head.querySelector('.vq-card-sub').insertBefore(haibanTag(all ? '廃番' : '廃番あり ' + hb + '件'), head.querySelector('.vq-card-sub').firstChild);
                if (all) card.classList.add('vq-card-haiban');
            }
            if (one) head.querySelector('.vq-card-arrow').textContent = '＋';
            var body = document.createElement('div');
            body.className = 'vq-card-body';
            function open() {
                if (body.childNodes.length) return;
                if (g.url) {
                    var lk = document.createElement('a');
                    lk.className = 'vq-card-link'; lk.href = g.url; lk.target = '_blank'; lk.rel = 'noopener'; lk.textContent = '製品ページを見る ↗';
                    body.appendChild(lk);
                }
                var grid = document.createElement('div'); grid.className = 'vq-card-grid';
                g.items.forEach(function (c) {
                    var b = document.createElement('button');
                    b.type = 'button'; b.className = 'vq-cand' + (c.haiban ? ' vq-haiban' : '');
                    b.innerHTML = '<span class="vq-cand-model"></span><span class="vq-cand-cat"></span>';
                    b.querySelector('.vq-cand-model').textContent = c.model;
                    b.querySelector('.vq-cand-cat').textContent = shortName(c.name);
                    if (c.haiban) b.querySelector('.vq-cand-model').insertBefore(haibanTag('廃番'), b.querySelector('.vq-cand-model').firstChild);
                    b.onclick = function () { addPicked(c.model, qty, c.haiban); };
                    grid.appendChild(b);
                });
                body.appendChild(grid);
            }
            head.onclick = function () {
                if (one) { addPicked(g.items[0].model, qty, g.items[0].haiban); return; }
                open();
                var on = card.classList.toggle('vq-open');
                head.querySelector('.vq-card-arrow').textContent = on ? '▲' : '▼';
                setTimeout(updSb, 0);
            };
            card.appendChild(head); card.appendChild(body);
            box.appendChild(card);
            // 品番そのものを言ったとき・製品が1つに絞れたとき：最初のカードは開いておく
            if (!one && gi === 0 && (g.strong || groups.length === 1)) { open(); card.classList.add('vq-open'); head.querySelector('.vq-card-arrow').textContent = '▲'; }
            if (g.url && gi < 6 && window.NNZumen) NNZumen.want(g.url);   // 図面の一覧を先に読んでおく
        });
        fitCands();
    }
    // カードの製品名：「宅配ボックス（プチ宅）｜前入前出…」のような長い名前の区切りを見やすくする
    function cardName(n) { return String(n || '').replace(/\s*[｜|]\s*/g, '　').trim(); }

    function addPicked(model, qty, haiban) {
        fixTextNow();
        var hit = picked.filter(function (p) { return p.model === model; })[0];
        if (hit) { if (qty) hit.qty = qty; }
        else picked.push({ model: model, qty: qty || '1', haiban: haiban });
        renderPicked();
    }

    // ---------- 前回の依頼（この端末に最大5件まで覚える） ----------
    var HKEY = 'nasta_vq_hist';
    function loadHist() {
        try { var h = JSON.parse(localStorage.getItem(HKEY) || '[]'); return Array.isArray(h) ? h.filter(function (x) { return x && Array.isArray(x.items) && x.items.length; }) : []; }
        catch (e) { return []; }
    }
    function saveHist(entry) {
        return;   // 前回の依頼は覚えない（欄を削除したため）
        try {
            var sig = JSON.stringify([entry.bukken, entry.items]);
            var h = loadHist().filter(function (x) { return JSON.stringify([x.bukken, x.items]) !== sig; });   // 同じ内容は新しい方だけ残す
            h.unshift(entry);
            localStorage.setItem(HKEY, JSON.stringify(h.slice(0, 5)));
        } catch (e) {}
    }
    function renderHist() {
        // 「前回の依頼から」の欄は使わない（本人の指示で削除）。端末に残っていた記録も消す
        $('vqHist').style.display = 'none';
        try { localStorage.removeItem(HKEY); } catch (e) {}
        return;
        var h = picked.length ? [] : loadHist().slice(0, 3);        // 品番を選んだら隠す（画面に入りきるように）
        $('vqHist').style.display = h.length ? 'block' : 'none';
        var box = $('vqHistList');
        box.innerHTML = '';
        h.forEach(function (x) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'vq-hist';
            b.innerHTML = '<div class="vq-hist-top"></div><div class="vq-hist-items"></div>';
            b.querySelector('.vq-hist-top').textContent = (x.d || '') + (x.bukken ? '　' + x.bukken : '');
            b.querySelector('.vq-hist-items').textContent = x.items.map(function (p) { return p.model + ' ×' + (p.qty || 1); }).join('、');
            b.onclick = function () {
                picked = x.items.map(function (p) { return { model: p.model, qty: String(p.qty || '1'), haiban: p.haiban ? 1 : 0 }; });
                if (x.bukken && !$('vqBukken').value) { $('vqBukken').value = x.bukken; $('vqBukken').dataset.manual = '1'; }
                renderPicked();
                setStatus('前回と同じ内容を入れました。台数や物件名を直せます');
            };
            box.appendChild(b);
        });
    }

    // ---------- カタログ定価（prices.js：総合カタログから読み取った値。見積の目安） ----------
    function yen(n) { return '¥' + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
    // 定価を探す。戻り値は { pr: [税込, 税別, …], exact: 品番そのものの定価か }。無ければ null
    // 基本の品番のすぐ後ろにハイフン無しで付く記号が「色」か「左右勝手」だけか（＝基本の品番と同じ定価とみてよいか）。
    // 英字なら何でもよいわけではない：錠の種類（K・PK・R など）は値段が変わる（定価表に 27,800円→52,800円 の例がある）。
    // そのため、記号が色の一覧にあり、しかも製品名の中身（｜の後ろ）に色の名前があるとき／L・R で製品名に左勝手・右勝手とあるときだけ認める
    var PCOL = ['BK', 'SK', 'W', 'WH', 'MWH', 'SV', 'S', 'ST', 'DB', 'BR', 'G', 'GS', 'LG', 'MLG', 'SG', 'CG', 'GK', 'RD', 'MG'];
    var PCOLW = /ブラック|ホワイト|シルバー|ステンレス|ブロンズ|グレー|ブラウン|ガンメタ|レッド|ボルドー|アッシュ|ウッド|ゴールド|ベージュ|ネイビー|グリーン|ブルー|アイボリー/;
    var OPT_OF = null;
    function optOf(code) {
        if (!OPT_OF) { OPT_OF = {}; HINBAN_LIST.forEach(function (r) { var i = (r[1] || '').indexOf('｜'); OPT_OF[r[0]] = i < 0 ? '' : r[1].slice(i + 1); }); }
        return OPT_OF[code] || '';
    }
    function sameBase(code, rest) {
        var t = rest.split('-')[0], opt = optOf(code);
        if (PCOL.indexOf(t) >= 0 && PCOLW.test(opt)) return true;
        if ((t === 'L' || t === 'R') && /左勝手|右勝手/.test(opt)) return true;
        return false;
    }
    function priceInfo(code) {
        var P = window.NN_PRICES;
        if (!P) return null;
        if (P[code]) return { pr: P[code], exact: true };
        // 色や中身の記号を後ろから外しながら探す（KS-MB4002PY-2PK-S → KS-MB4002PY-2PK）。これは「基本仕様の定価」で、色・仕様で変わることがある
        for (var n = code.length - 1; n > 4; n--) {
            var k = code.slice(0, n), p = P[k];
            if (!p) continue;
            if (code.charAt(n) === '-') return { pr: p, exact: false };
            if (p[2] && /\d$/.test(k) && /^[A-Z]/.test(code.charAt(n))) return { pr: p, exact: false };   // 表の「-2」（2戸用の基本の錠）→ -2L・-2C など
            if (/\d$/.test(k) && /^[A-Z]/.test(code.charAt(n)) && sameBase(code, code.slice(n))) return { pr: p, exact: false };   // 色・左右勝手の記号がハイフン無しで続く（-A02BK・-M3L-TBD など）
        }
        return null;
    }
    // 合計。定価の分からない品番が1つでもあれば、金額は出さない（一部だけの合計を全体の金額と見まちがえると危ないため）
    function renderTotal() {
        var t = $('vqTotal');
        if (!t) return;
        var inc = 0, exc = 0, none = 0, any = 0, rough = 0;
        picked.forEach(function (p) {
            var q = parseInt(p.qty, 10) || 0, i = priceInfo(p.model);
            if (!i) { none++; return; }
            any++; if (!i.exact) rough++;
            inc += i.pr[0] * q; exc += i.pr[1] * q;
        });
        t.style.display = (any || none) && window.NN_PRICES ? 'block' : 'none';
        t.classList.toggle('vq-warn', none > 0);
        if (none) {
            t.innerHTML = '合計金額は表示できません<small>定価設定なしの品番が' + none + '件あるため、合計は出していません。</small>';
            return;
        }
        t.innerHTML = '合計の目安：' + yen(exc) + '（税別）／ ' + yen(inc) + '（税込）' +
            '<small>総合カタログvol.8の定価です（掛け率・送料・工事費は含みません）' +
            (rough ? '。' + rough + '件は基本仕様の定価で計算しています（色・仕様により変わります）' : '') + '</small>';
    }

    // 画面を下へ動かさずに見られるよう、入りきらないときは候補の枠を低くする（候補は隠さない。枠の中でスクロールできる）
    function fitCands() {
        var dlg = $('voiceDialog'), box = dlg && dlg.firstElementChild, cs = $('vqCands');
        if (!box || dlg.style.display === 'none') return;
        cs.style.maxHeight = '';
        var over = box.scrollHeight - box.clientHeight;
        if (over > 1) cs.style.maxHeight = Math.max(140, cs.clientHeight - over) + 'px';   // 最低でも3段は見せる（足りない分は画面全体を動かして見る）
        updSb();
    }
    window.addEventListener('resize', function () { setTimeout(fitCands, 50); });

    // 品番から製品ページのURLを探す（HINBAN_LIST の5列目）
    function urlOf(model) {
        var L = window.HINBAN_LIST || (typeof HINBAN_LIST !== 'undefined' ? HINBAN_LIST : null);
        if (!L) return '';
        for (var i = 0; i < L.length; i++) if (L[i][0] === model && L[i][4]) return L[i][4];
        return '';
    }

    // 製品ページのURLから代表画像を探す（images.js の NN_IMG：'カテゴリ/番号' → 画像のファイル名）
    function imgOfUrl(u) {
        var m = String(u || '').match(/\/product\/([^\/]+)\/(\d+)\.html/);
        var f = m && window.NN_IMG && NN_IMG[m[1] + '/' + m[2]];
        return f ? 'https://www.nasta.co.jp/product/upload_image/' + f : '';
    }
    function imgOf(model) { return imgOfUrl(urlOf(model)); }
    function updImgNote() {
        var n = $('vqImgNote');
        if (n) n.style.display = $('vqPicked').querySelector('.vq-row-img') ? 'block' : 'none';
    }

    // 依頼ボタン：品番を選んだとき、または話した内容（文字）があるときに押せる
    function updSend() {
        var ok = picked.length > 0 || !!$('vqText').value.trim();
        $('vqSend').disabled = !ok;
        $('vqSend').style.opacity = ok ? '1' : '0.45';
        ['vqCopy', 'vqSms', 'vqSmsAsk'].forEach(function (id) { $(id).disabled = !ok; $(id).style.opacity = ok ? '1' : '0.45'; });
    }

    // 廃番の印（赤地に白字・⚠付き）
    function haibanTag(t) {
        var e = document.createElement('span');
        e.className = 'nn-haiban-tag'; e.textContent = '⚠' + t;
        return e;
    }

    function renderPicked() {
        var box = $('vqPicked');
        box.innerHTML = '';
        $('vqPickedWrap').style.display = picked.length ? 'block' : 'none';
        updSend();
        picked.forEach(function (p, i) {
            var row = document.createElement('div');
            row.className = 'vq-row';
            row.innerHTML = '<span class="vq-row-no">' + (i + 1) + '</span><span class="vq-row-model"></span>' +
                '<input type="number" min="1" inputmode="numeric" class="vq-qty"><span class="vq-unit">台</span>' +
                '<button type="button" class="vq-del">×</button>';
            row.querySelector('.vq-row-model').textContent = p.model;
            if (p.haiban) row.querySelector('.vq-row-model').insertBefore(haibanTag('廃番'), row.querySelector('.vq-row-model').firstChild);
            var pi = priceInfo(p.model), ps = document.createElement('span');
            ps.className = 'vq-row-price' + (pi ? '' : ' vq-noprice');
            ps.textContent = pi ? '定価 ' + yen(pi.pr[1]) + '（税別' + (pi.exact ? '' : '・基本仕様') + '）' : '定価設定なし';
            if (window.NN_PRICES) row.querySelector('.vq-row-model').appendChild(ps);   // 定価の一覧があるときだけ
            var url = urlOf(p.model);   // 製品ページへのリンク（品番一覧にページがあるときだけ）
            if (url) {
                var lk = document.createElement('a');
                lk.className = 'vq-row-link'; lk.href = url; lk.target = '_blank'; lk.rel = 'noopener';
                lk.textContent = '製品ページ ↗';
                (ps.parentNode ? ps : row.querySelector('.vq-row-model')).appendChild(lk);   // 定価と同じ行に並べる（行を高くしない）
                // 図面（CAD PDF）。一覧が読めるまでは製品ページの「ダウンロード」欄を開き、読めたらその品番の図面PDFに切り替える
                var zk = document.createElement('a');
                zk.className = 'vq-row-link'; zk.target = '_blank'; zk.rel = 'noopener';
                zk.textContent = '図面 ↗';
                zk.href = url + '#download';
                lk.parentNode.appendChild(zk);
                if (window.NNZumen) {
                    var setZ = function () { var z = NNZumen.get(p.model, url); if (z) zk.href = z; };
                    setZ(); NNZumen.want(url, setZ);
                }
            }
            var img = imgOf(p.model);   // 代表画像（製品ページの画像。一覧にあるときだけ）
            if (img) {
                var ib = document.createElement('div');
                ib.className = 'vq-row-img';
                var im = document.createElement('img');
                im.alt = ''; im.loading = 'lazy'; im.referrerPolicy = 'no-referrer';
                im.onerror = function () { ib.remove(); updImgNote(); };
                im.src = img;
                ib.appendChild(im);
                row.insertBefore(ib, row.querySelector('.vq-qty'));
            }
            var q = row.querySelector('.vq-qty');
            q.value = p.qty;
            q.oninput = function () { p.qty = q.value; p.manualQty = true; renderTotal(); };
            row.querySelector('.vq-del').onclick = function () { picked.splice(i, 1); renderPicked(); };
            box.appendChild(row);
        });
        var nt = document.createElement('div');
        nt.id = 'vqImgNote'; nt.className = 'vq-img-note';
        nt.textContent = '※画像は製品ページからの引用のため、必ずしも当該製品と一致しない場合があります。';
        box.appendChild(nt);
        updImgNote();
        var tt = document.createElement('div');
        tt.id = 'vqTotal'; tt.className = 'vq-total';
        box.appendChild(tt);
        renderTotal();
        renderHist();
        fitCands();
    }

    // 🎤の見た目と状態（聞き取りそのものは speech.js の NNSpeech がする）
    var sess = 0;          // 閉じたあとに届いた文字を捨てるための番号
    function setMicUi(on, msg) {
        listening = on;
        var kb = window.NNSpeech && NNSpeech.useKeyboard();     // iPhone：キーボードの音声入力で話す
        $('vqMic').classList.toggle('vq-on', on);
        $('vqMicLabel').textContent = on ? '聞いています（押すと止まる）' : kb ? '話す（キーボード右下のマイクボタン）' : '押して話す';
        if (msg) setStatus(msg);
        else if (on) setStatus('聞いています…');
        else if (/^聞いています…/.test($('vqStatus').textContent)) setStatus('候補から品番を選んでください');
    }
    // 画面を閉じる・開き直す・ほかのアプリへ切り替えるとき：止めて、あとから届く文字も捨てる
    function stopMic() {
        sess++;
        if (listening) setMicUi(false);
        if (window.NNSpeech) NNSpeech.stop();
    }

    // 音声の聞き違いを、文字の欄に出す前に直す（ナスタの製品名でよく起きるもの）
    var HEARD = [[/n\s*a\s*s\s*t\s*a?\s*r?\s*i?\s*n\s*t\s*e\s*r\s*[a-z]*\.?/gi, 'ナスタインターホン'], [/inter\s*(?:phone|fone|hon|ron)\.?/gi, 'インターホン'],
                 [/nasta/gi, 'ナスタ'], [/ナスタ?インター(?:ロン|フォン|ホン)?(?=\s*[2２通ツ])/g, 'ナスタインターホン'], [/ツー\s*ライト/g, 'ライト'],
                 [/ハイ[フコ]ン/g, '-'],[/(インター[ホフ]ォ?ン)\s*(通|ツー|つー|2)/g, 'インターホン2'], [/[ラダバマ]スタ(?=\s*(インター|ボックス|BOX|ポスト|宅配|の))/g, 'ナスタ'],
                 [/茄子(?:田|た)/g, 'ナスタ'], [/(?:プチ|ぷち|ブチ|プッチ|プティ)\s*(?:自宅|じたく|タク|たく|卓|拓|択|沢|託|炊く|焚く)/g, 'プチ宅'], [/(^|[\s、。,])(?:自宅|時宅|字宅)(?=$|[\s、。,]|の|を|ユニット|UNIT|unit|ボックス|宅配|[0-9０-９])/g, '$1プチ宅'], [/(?:松田|マスタ|マツダ|那須田|なすた)(?=\s*(?:の)?\s*(?:インター|ボックス|BOX|ポスト|宅配))/g, 'ナスタ'], [/ナスタボックス\s*(通|ツー)/g, 'ナスタボックス2']];
    function fixHeard(t) { HEARD.forEach(function (h) { t = t.replace(h[0], h[1]); }); return t; }
    var KB_MSG = 'キーボード右下のマイクボタンを押して話してください。話し終わったら、キーボードの外を押します。';
    function startListen() {
        if (!window.NNSpeech) return;
        if (NNSpeech.useKeyboard()) {                                    // iPhone：キーボードの音声入力
            var tx = $('vqText');
            if (tx.value.trim()) tx.value = tx.value.trim() + ' ';
            NNSpeech.focusForDictation(tx);
            setStatus(KB_MSG);
            return;
        }
        if (listening) { setMicUi(false); NNSpeech.stop(); return; }   // 聞いている最中に押したら止める
        var my = ++sess;
        var base = $('vqText').value.trim();
        var errMsg = '';
        setMicUi(true);
        NNSpeech.listen({
            onText: function (t) {
                if (my !== sess) return;
                $('vqText').value = (base ? base + ' ' : '') + fixHeard(t);
                lastPart = base ? fixHeard(t) : '';
                renderCandidates();
            },
            onError: function (code) {
                if (my !== sess) return;
                errMsg = (code === 'not-allowed' || code === 'service-not-allowed')
                    ? 'マイクが使えません。設定でマイクと音声入力を許可してください。'
                    : code === 'no-speech' ? '声が聞こえませんでした。もう一度押して話してください。'
                    : code === 'aborted' ? ''
                    : code === 'audio-capture' ? 'マイクが使えません。設定でマイクを許可してください。'
                    : '聞き取れませんでした（' + code + '）。もう一度押して話してください。';
            },
            onEnd: function () {
                if (my !== sess) return;
                if (listening) setMicUi(false, errMsg);
            }
        });
    }
    // ほかのアプリへ切り替えたら止めておく（戻ったときにボタンが固まらないように）
    document.addEventListener('visibilitychange', function () { if (document.hidden && listening) stopMic(); });

    window.showVoiceDialog = function (keepPicked) {
        if (keepPicked !== true) picked = [];
        $('vqText').value = '';
        ['vqBukken', 'vqIrai', 'vqNouki'].forEach(function (id) { $(id).value = ''; $(id).dataset.manual = ''; });
        $('vqCands').innerHTML = '';
        $('vqCandsLabel').textContent = '品番の候補（押すと追加）';
        updSb();
        renderPicked();
        stopMic();
        if (Rec || (window.NNSpeech && NNSpeech.isIos)) {
            $('vqMicWrap').style.display = 'block';
            setStatus('例：「KS-MB301Sを3台、物件名は〇〇マンション、依頼元は〇〇建設、納期は来月末」');
        } else {
            $('vqMicWrap').style.display = 'none';
            setStatus('このブラウザでは音声が使えません。下の欄に品番を入力してください。');
        }
        setMicUi(false);
        if (window.NNSpeech && NNSpeech.isIos) setStatus('緑のボタンを押し、キーボード右下のマイクボタンで話してください。例：「KS-MB301Sを3台、物件名は〇〇マンション、依頼元は〇〇建設、納期は来月末」');
        $('voiceDialog').style.display = 'flex';
    };
    window.closeVoiceDialog = function () {
        stopMic();
        $('voiceDialog').style.display = 'none';
    };
    window.vqMic = startListen;
    window.vqTyped = function () { lastPart = ''; renderCandidates(); };   // 手で書き換えたら全体から探す
    // 手で書き換えた欄は、そのあと話しても上書きしない
    // 聞きまちがいを、欄の文字でも直す（「プチタク」「自宅」→「プチ宅」など）。
    // 音声入力の最中に欄を書き換えると入力が乱れるので、キーボードを閉じたとき・候補を押したとき・送るときに直す
    function fixTextNow() {
        var tx = $('vqText'), f = fixHeard(tx.value);
        if (f !== tx.value) { tx.value = f; return true; }
        return false;
    }
    document.addEventListener('DOMContentLoaded', function () {
        var tx = $('vqText'), dlg = $('voiceDialog');
        if (!tx || !dlg) return;
        tx.addEventListener('blur', function () { if (fixTextNow()) renderCandidates(); });
        // 欄の外を押したら、確実にキーボードを閉じる（iPhone は何もない所を押しただけでは閉じないことがある）
        dlg.addEventListener('touchend', function (e) {
            var t = e.target;
            if (document.activeElement === tx && t !== tx && !(t.closest && t.closest('input,textarea'))) tx.blur();
        }, { passive: true });
    });
    window.vqManual = function (el) { el.dataset.manual = el.value ? '1' : ''; };
    // ほかの画面（後継品を調べる）から品番を足して、見積の画面を開く
    window.vqOpenWith = function (model) {
        picked = [];
        showVoiceDialog(true);
        addPicked(model, '1', 0);
    };
    window.vqParse = { bukken: readBukken, nouki: readNouki, irai: readIrai, all: parseFields, cands: findCandidates };

    // 選んだ品番と数量を入れた見積依頼メールを開く
    var sendMode = 'mail';   // 'mail'：メールアプリ／'sms'：ショートメッセージ／'copy'：本文をコピー
    // 作った本文を、メールアプリで開く／ショートメッセージで開く／コピーする
    function deliver(subject, body, sms) {
        if (sendMode === 'sms') { closeVoiceDialog(); nnOpenSms(sms); return; }
        if (sendMode !== 'copy') { closeVoiceDialog(); nnOpenMail(email, subject, body); return; }
        var b = $('vqCopy');
        nnCopy(body).then(function (ok) {
            b.textContent = ok ? '✓ コピーしました（貴社専用メールに貼り付け）' : 'コピーできませんでした。もう一度押してください';
            setStatus(ok ? '✓ 本文をコピーしました。貴社専用メールを開いて貼り付けてください。' : 'コピーできませんでした。もう一度押してください。', true);
            try { $('vqStatus').scrollIntoView({ block: 'nearest' }); } catch (x) {}
            setTimeout(function () { b.textContent = '本文をコピー'; }, 6000);
        });
    }
    window.copyVoiceQuote = function () { sendMode = 'copy'; try { sendVoiceQuote(); } finally { sendMode = 'mail'; } };
    // ショートメッセージ：kind は 'quote'（見積依頼）か 'ask'（相談・確認）。用件はお客さまがボタンで選ぶ（こちらで決めつけない）
    var smsKind = 'quote';
    window.smsVoiceQuote = function (kind) { smsKind = kind === 'ask' ? 'ask' : 'quote'; sendMode = 'sms'; try { sendVoiceQuote(); } finally { sendMode = 'mail'; } };
    // ショートメッセージの文。宛名とあいさつは入れ、URLは入れない。空の項目は書かない
    function smsText(said) {
        var b = $('vqBukken').value.trim(), i = $('vqIrai').value.trim(), n = $('vqNouki').value.trim();
        var items = '';
        picked.forEach(function (p, k) { items += (k + 1) + ') ' + p.model + (p.haiban ? '（廃番・後継品希望）' : '') + ' ×' + (p.qty || '1') + '台\n'; });
        return '佐野様\nお世話になっております。\n' + (smsKind === 'ask' ? '下記の件でご相談です。' : '下記の見積をお願いします。') + '\n\n' +
            (b ? '物件名：' + b + '\n' : '') + (i ? '依頼元：' + i + '\n' : '') + items +
            (n ? '希望納期：' + n + '\n' : '') +
            ((smsKind === 'ask' || !picked.length) && said ? '内容：' + said + '\n' : '') +
            '\nよろしくお願いします。';
    }
    window.sendVoiceQuote = function () {
        fixTextNow();
        var said = $('vqText').value.trim();
        if (!picked.length) {
            // 品番を選んでいない：話した内容（要望・相談）をそのままメールに入れる
            if (!said) return;
            var body0 = '株式会社ナスタ\r\n札幌支店\r\n佐野様\r\n\r\nお世話になっております。\r\n以下の内容でご相談させてください。\r\n\r\n' +
                '・物件名：' + $('vqBukken').value.trim() + '\r\n・依頼元：' + $('vqIrai').value.trim() + '\r\n\r\n' +
                '・ご要望/ご相談内容：\r\n' + said + '\r\n\r\n' +
                '・希望納期：' + $('vqNouki').value.trim() + '\r\n\r\nよろしくお願い致します。\r\n\r\n';
            deliver('■ご相談（音声）', body0, smsText(said));
            return;
        }
        var lines = '';
        picked.forEach(function (p, i) {
            var u = urlOf(p.model);
            lines += '・製品' + (i + 1) + '：' + p.model + (p.haiban ? '（廃番・後継品のご提案希望）' : '') + '\r\n' +
                     (u ? '・製品ページ：\r\n' + u + '\r\n' : '') +   // URLだけの行にする（前に全角文字が付くとリンクにならないメールソフトがある）
                     '・数量：' + (p.qty || '') + '\r\n\r\n';
        });
        var body = '株式会社ナスタ\r\n札幌支店\r\n佐野様\r\n\r\nお世話になっております。\r\n以下の内容で見積をお願いします。\r\n\r\n' +
            '・物件名：' + $('vqBukken').value.trim() + '\r\n・依頼元：' + $('vqIrai').value.trim() + '\r\n\r\n' + lines +
            '・希望納期：' + $('vqNouki').value.trim() + '\r\n・相談/質問事項：\r\n\r\n' +
            '（音声入力の内容：' + $('vqText').value.trim() + '）\r\n\r\nよろしくお願い致します。\r\n\r\n';
        var now = new Date();
        saveHist({ d: (now.getMonth() + 1) + '/' + now.getDate(), bukken: $('vqBukken').value.trim(),
                   items: picked.map(function (p) { return { model: p.model, qty: p.qty || '1', haiban: p.haiban ? 1 : 0 }; }) });
        deliver('■見積依頼（音声）', body, smsText(said));
    };
})();
