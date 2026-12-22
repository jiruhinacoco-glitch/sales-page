// 音声見積の「選定中」に出す代表画像：製品ページURL → 画像URL（製品ページの画像を引用）
// 一覧に無い製品は画像を出さない。画像が読めないときも自動で消える
var NN_IMAGES = {
    // KS-MB4002PY/PU
    'https://www.nasta.co.jp/product/post/108.html': 'https://www.nasta.co.jp/product/upload_image/MB4002PY-2L-S_720%C3%97540px_23.jpg',
    // Nasta Interphone 2（KS-ND02A/B 一式）
    'https://www.nasta.co.jp/product/electrical/006.html': 'https://www.nasta.co.jp/product/upload_image/ND02A-B-BK_front_LED-on_25.jpg',
    'https://www.nasta.co.jp/product/electrical/007.html': 'https://www.nasta.co.jp/product/upload_image/ND02A-B-BK_front_LED-on_25.jpg',
    'https://www.nasta.co.jp/product/electrical/008.html': 'https://www.nasta.co.jp/product/upload_image/ND02A-B-BK_front_LED-on_25.jpg',
    'https://www.nasta.co.jp/product/electrical/009.html': 'https://www.nasta.co.jp/product/upload_image/ND02A-B-BK_front_LED-on_25.jpg',
    'https://www.nasta.co.jp/product/electrical/010.html': 'https://www.nasta.co.jp/product/upload_image/ND02A-B-BK_front_LED-on_25.jpg',
    'https://www.nasta.co.jp/product/electrical/011.html': 'https://www.nasta.co.jp/product/upload_image/ND02A-B-BK_front_LED-on_25.jpg'
};
