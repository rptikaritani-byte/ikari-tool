/* 550円せどりのイカリ 仕入れ判断ツール
 * すべての計算はこの端末の中だけで行います（外部通信なし）。
 */
(function () {
  'use strict';

  var FEE_RATE = 0.10; // 販売手数料10％

  // ===== チェック項目（初心者向け説明つき） =====
  var CHECKS = [
    {
      id: 'history',
      name: '① 販売履歴',
      q: '同じ商品が実際に「売れた」記録はありますか？',
      help: '<p>メルカリで商品名を検索し、絞り込みで「売り切れ」を選ぶと、実際に売れた商品が見られます。</p>' +
            '<ul><li><b>OK</b>：同じ商品（型番・色・サイズ）が直近で売れている</li>' +
            '<li><b>わからない</b>：似た商品はあるが、同じ物か判断できない</li>' +
            '<li><b>NG</b>：売れた記録が見つからない</li></ul>' +
            '<p>「出品中」の価格ではなく「売れた価格」を見るのがポイントです。</p>'
    },
    {
      id: 'condition',
      name: '② 商品状態',
      q: '傷・汚れ・付属品・動作に問題はありませんか？',
      help: '<p>中古品は状態で売れる値段が大きく変わります。購入前に必ず確認しましょう。</p>' +
            '<ul><li>目立つ傷・汚れ・ニオイ・日焼けがないか</li>' +
            '<li>箱・説明書・付属品がそろっているか</li>' +
            '<li>電池や電源を入れて動くか（家電・おもちゃなど）</li>' +
            '<li>本・CDなら書き込みや盤面の傷がないか</li></ul>' +
            '<p>確認できない場合は「わからない」を選びましょう。</p>'
    },
    {
      id: 'market',
      name: '③ 相場',
      q: '予想販売価格は、売れた価格の相場に合っていますか？',
      help: '<p>「売り切れ」の商品を複数件見て、だいたいの売れ値（相場）をつかみます。</p>' +
            '<ul><li><b>OK</b>：同じ状態の商品が、予想販売価格前後で何件も売れている</li>' +
            '<li><b>わからない</b>：売れた件数が少なく、価格がバラバラ</li>' +
            '<li><b>NG</b>：予想販売価格が相場より高すぎる</li></ul>' +
            '<p>迷ったら、売れた価格の中で<b>低め</b>の金額で計算すると安全です。</p>'
    },
    {
      id: 'speed',
      name: '④ 売れ行き',
      q: '最近もよく売れていますか？（売れるスピード）',
      help: '<p>利益が出ても、なかなか売れないとお金が戻ってきません。</p>' +
            '<ul><li><b>OK</b>：直近1か月ほどの間に何件も売れている</li>' +
            '<li><b>わからない</b>：売れているが、間隔があいている</li>' +
            '<li><b>NG</b>：最後に売れたのがかなり前／出品中の数がとても多い</li></ul>' +
            '<p>同じ商品の「出品中」が多すぎると、ライバルが多く売れにくくなります。</p>'
    },
    {
      id: 'sellable',
      name: '⑤ 販売可能性',
      q: 'その商品は問題なく出品・販売できますか？',
      help: '<p>そもそも出品できない商品や、トラブルになりやすい商品は避けましょう。</p>' +
            '<ul><li>フリマアプリの禁止出品物・ルールに当てはまらないか</li>' +
            '<li>偽物（コピー品）の可能性がないか</li>' +
            '<li>販売に資格や許可が必要な商品ではないか（医薬品・化粧品の小分けなど）</li>' +
            '<li>リコール対象品や使用期限切れではないか</li></ul>' +
            '<p>少しでも不安があれば「わからない」を選び、規約を確認しましょう。</p>'
    }
  ];

  var CHOICES = [
    { value: 'ok', label: '◯ OK' },
    { value: 'unknown', label: '△ わからない' },
    { value: 'ng', label: '✕ NG' }
  ];

  // ===== 計算ロジック =====
  function calcProfit(v) {
    var fee = Math.floor(v.price * FEE_RATE); // 手数料（1円未満切り捨て）
    var profit = v.price - fee - v.cost - v.shipping - v.packing;
    var rate = v.price > 0 ? (profit / v.price) * 100 : null;
    // 赤字にならない最低販売価格：price - floor(price*0.1) >= 費用合計 となる最小のprice
    var totalCost = v.cost + v.shipping + v.packing;
    var breakeven = Math.ceil(totalCost / (1 - FEE_RATE));
    while (breakeven > 0 && (breakeven - 1) - Math.floor((breakeven - 1) * FEE_RATE) >= totalCost) breakeven--;
    while (breakeven - Math.floor(breakeven * FEE_RATE) < totalCost) breakeven++;
    return { fee: fee, profit: profit, rate: rate, breakeven: breakeven };
  }

  /**
   * 判定ルール
   *  見送り  ：赤字（利益0円以下）／NGが1つでもある
   *  仕入れ候補：目標利益以上 ＆ 5項目すべてOK
   *  要確認  ：上記以外（利益が目標未満、「わからない」がある、未回答がある）
   */
  function judge(hasPrice, result, target, answers) {
    var reasons = [];
    var ng = [], unknown = [], blank = [];

    CHECKS.forEach(function (c) {
      var a = answers[c.id];
      if (a === 'ng') ng.push(c.name);
      else if (a === 'unknown') unknown.push(c.name);
      else if (!a) blank.push(c.name);
    });

    if (!hasPrice) {
      return { level: 'wait', reasons: ['予想販売価格を入力してください。'] };
    }

    var skip = false, check = false;

    if (result.profit <= 0) {
      skip = true;
      reasons.push('利益が' + yen(result.profit) + 'で、赤字（または利益なし）です。');
    } else if (result.profit < target) {
      check = true;
      reasons.push('利益' + yen(result.profit) + 'は、目標利益' + yen(target) + 'に届いていません。');
    } else {
      reasons.push('利益' + yen(result.profit) + 'で、目標利益' + yen(target) + '以上です。');
    }

    if (ng.length) {
      skip = true;
      reasons.push('NGの項目があります：' + ng.join('、'));
    }
    if (unknown.length) {
      check = true;
      reasons.push('「わからない」の項目があります：' + unknown.join('、') + '。もう一度調べてみましょう。');
    }
    if (blank.length) {
      check = true;
      reasons.push('まだ答えていない項目があります：' + blank.join('、'));
    }
    if (!ng.length && !unknown.length && !blank.length) {
      reasons.push('5項目すべてOKです。');
    }

    var level = skip ? 'skip' : (check ? 'check' : 'buy');
    return { level: level, reasons: reasons };
  }

  function yen(n) {
    var sign = n < 0 ? '−' : '';
    return sign + Math.abs(n).toLocaleString('ja-JP') + '円';
  }

  // Node.jsでのテスト用（ブラウザでは使われません）
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { calcProfit: calcProfit, judge: judge, CHECKS: CHECKS };
    return;
  }

  // ===== 画面 =====
  var $ = function (id) { return document.getElementById(id); };
  var inputs = ['cost', 'price', 'shipping', 'packing', 'target'].map($);

  function buildChecks() {
    var wrap = $('checks');
    CHECKS.forEach(function (c) {
      var box = document.createElement('div');
      box.className = 'check';
      var html =
        '<div class="check-head"><div>' +
          '<p class="check-name">' + c.name + '</p>' +
          '<p class="check-q">' + c.q + '</p>' +
        '</div>' +
        '<button type="button" class="help-btn" aria-expanded="false" aria-controls="help-' + c.id + '" aria-label="' + c.name + 'の説明">？</button>' +
        '</div>' +
        '<div class="help" id="help-' + c.id + '">' + c.help + '</div>' +
        '<div class="choices" role="radiogroup" aria-label="' + c.name + '">';
      CHOICES.forEach(function (ch) {
        var id = c.id + '-' + ch.value;
        html += '<input type="radio" name="' + c.id + '" id="' + id + '" value="' + ch.value + '">' +
                '<label for="' + id + '">' + ch.label + '</label>';
      });
      html += '</div>';
      box.innerHTML = html;
      wrap.appendChild(box);
    });

    wrap.addEventListener('click', function (e) {
      var btn = e.target.closest('.help-btn');
      if (!btn) return;
      var panel = $(btn.getAttribute('aria-controls'));
      var open = panel.classList.toggle('open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    wrap.addEventListener('change', update);
  }

  function num(el) {
    var n = parseInt(el.value, 10);
    return isNaN(n) || n < 0 ? 0 : n;
  }

  function getAnswers() {
    var a = {};
    CHECKS.forEach(function (c) {
      var sel = document.querySelector('input[name="' + c.id + '"]:checked');
      a[c.id] = sel ? sel.value : '';
    });
    return a;
  }

  var VERDICTS = {
    wait:  { cls: 'verdict-wait',  icon: '✍️', label: '入力してください' },
    buy:   { cls: 'verdict-buy',   icon: '✅', label: '仕入れ候補' },
    check: { cls: 'verdict-check', icon: '⚠️', label: '要確認' },
    skip:  { cls: 'verdict-skip',  icon: '🚫', label: '見送り' }
  };

  function update() {
    var v = {
      cost: num($('cost')),
      price: num($('price')),
      shipping: num($('shipping')),
      packing: num($('packing'))
    };
    var target = num($('target'));
    var hasPrice = $('price').value !== '' && v.price > 0;
    var r = calcProfit(v);

    $('r-price').textContent = yen(v.price);
    $('r-fee').textContent = '−' + yen(r.fee);
    $('r-cost').textContent = '−' + yen(v.cost);
    $('r-shipping').textContent = '−' + yen(v.shipping);
    $('r-packing').textContent = '−' + yen(v.packing);
    $('r-profit').textContent = hasPrice ? yen(r.profit) : '−';
    $('r-rate').textContent = hasPrice && r.rate !== null ? r.rate.toFixed(1) + '％' : '−';
    $('r-breakeven').textContent = yen(r.breakeven) + '以上';

    var total = document.querySelector('.profit-total');
    total.classList.remove('plus', 'minus');
    if (hasPrice) total.classList.add(r.profit > 0 ? 'plus' : 'minus');

    var j = judge(hasPrice, r, target, getAnswers());
    var vd = VERDICTS[j.level];
    var box = $('verdict');
    box.className = 'verdict ' + vd.cls;
    $('verdict-icon').textContent = vd.icon;
    $('verdict-label').textContent = vd.label;

    var ul = $('reasons');
    ul.innerHTML = '';
    j.reasons.forEach(function (t) {
      var li = document.createElement('li');
      li.textContent = t;
      ul.appendChild(li);
    });
  }

  function reset() {
    inputs.forEach(function (el) { el.value = el.getAttribute('data-default') || ''; });
    document.querySelectorAll('.choices input').forEach(function (el) { el.checked = false; });
    document.querySelectorAll('.help.open').forEach(function (el) { el.classList.remove('open'); });
    document.querySelectorAll('.help-btn').forEach(function (el) { el.setAttribute('aria-expanded', 'false'); });
    update();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  buildChecks();
  inputs.forEach(function (el) { el.addEventListener('input', update); });
  $('reset').addEventListener('click', reset);
  update();
})();
