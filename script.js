/* 500円せどりのいかり 仕入れ判断ツール
 * すべての計算はこの端末の中だけで行います（外部通信なし）。
 */
(function () {
  'use strict';

  var FEE_RATE = 0.10; // 販売手数料10％

  // ===== 確認ポイント（初心者向け説明つき） =====
  var CHECKS = [
    {
      id: 'history',
      name: '① 売り切れ履歴',
      short: '売り切れ履歴が3件以上',
      q: 'メルカリに同一商品または比較可能な商品の売り切れ履歴が最低3件ありますか？',
      help: '<p>メルカリで商品名を検索し、絞り込みで「売り切れ」を選ぶと、実際に売れた商品が見られます。</p>' +
            '<ul><li><b>はい</b>：同じ商品、または型番・状態などが比べられる商品の売り切れが<b>3件以上</b>ある</li>' +
            '<li><b>いいえ</b>：売り切れが<b>1〜2件</b>しかない／見つからない</li></ul>' +
            '<p>1〜2件だけでは「たまたま売れた」可能性があるため、このツールでは3件以上を条件にしています。「出品中」ではなく「売り切れ」を数えるのがポイントです。</p>'
    },
    {
      id: 'condition',
      name: '② 商品状態',
      short: '商品状態に大きな問題がない',
      q: '商品の状態に大きな問題はありませんか？',
      help: '<p>中古品は状態で売れる値段が大きく変わります。購入前に必ず確認しましょう。</p>' +
            '<ul><li>目立つ傷・汚れ・ニオイ・日焼けがないか</li>' +
            '<li>箱・説明書・付属品がそろっているか</li>' +
            '<li>電池や電源を入れて動くか（家電・おもちゃなど）</li>' +
            '<li>本・CDなら書き込みや盤面の傷がないか</li></ul>' +
            '<p>確認できなかった場合は「いいえ」を選びましょう。</p>'
    },
    {
      id: 'market',
      name: '③ 相場',
      short: '売り切れ相場を参考に販売価格を設定',
      q: '予想販売価格は、メルカリの売り切れ相場を参考に設定しましたか？',
      help: '<p>「売り切れ」の商品を複数件見て、だいたいの売れ値（相場）をつかみ、それを元に予想販売価格を入れます。</p>' +
            '<ul><li><b>はい</b>：同じくらいの状態の商品が売れた価格を参考にした</li>' +
            '<li><b>いいえ</b>：出品中の価格や、なんとなくの金額で入れた</li></ul>' +
            '<p>迷ったら、売れた価格の中で<b>低め</b>の金額で計算すると安全です。</p>'
    }
  ];

  var CHOICES = [
    { value: 'yes', label: '◯ はい' },
    { value: 'no', label: '✕ いいえ' }
  ];

  // ===== 計算ロジック =====
  // 概算利益 ＝ 予想販売価格 − 販売手数料（10％・1円未満切り捨て）− 仕入れ価格 − 送料
  function calcProfit(v) {
    var fee = Math.floor(v.price * FEE_RATE); // 手数料（1円未満切り捨て）
    var profit = v.price - fee - v.cost - v.shipping;
    var rate = v.price > 0 ? (profit / v.price) * 100 : null;
    // 赤字にならない最低販売価格：price - floor(price*0.1) >= 費用合計 となる最小のprice
    var totalCost = v.cost + v.shipping;
    var breakeven = Math.ceil(totalCost / (1 - FEE_RATE));
    while (breakeven > 0 && (breakeven - 1) - Math.floor((breakeven - 1) * FEE_RATE) >= totalCost) breakeven--;
    while (breakeven - Math.floor(breakeven * FEE_RATE) < totalCost) breakeven++;
    return { fee: fee, profit: profit, rate: rate, breakeven: breakeven };
  }

  /**
   * 判定ルール
   *  仕入れ候補／基準クリア：概算利益が目標利益（初期値2,000円）以上 かつ 確認ポイント3項目すべて「はい」
   *  要確認／仕入れ基準未達：上記を1つでも満たさない（「いいえ」・未回答を含む）
   *  ※ 予想販売価格が未入力のときは「入力してください」
   */
  function judge(hasPrice, result, target, answers) {
    if (!hasPrice) {
      return { level: 'wait', reasons: ['予想販売価格を入力してください。'] };
    }

    var unmet = [], met = [];

    if (result.profit >= target) {
      met.push('利益条件：概算利益' + yen(result.profit) + 'が目標利益' + yen(target) + '以上です。');
    } else {
      unmet.push('利益条件：概算利益' + yen(result.profit) + 'が目標利益' + yen(target) +
                 'に届いていません（あと' + yen(target - result.profit) + '）。');
    }

    CHECKS.forEach(function (c) {
      var a = answers[c.id];
      if (a === 'yes') met.push(c.name + '：はい');
      else if (a === 'no') unmet.push(c.name + '：「いいえ」です（条件：' + c.short + '）。');
      else unmet.push(c.name + '：まだ回答されていません。');
    });

    if (unmet.length === 0) {
      return { level: 'buy', reasons: ['利益条件と確認ポイント3項目をすべて満たしています。'].concat(met) };
    }
    return { level: 'check', reasons: ['満たしていない条件があります：'].concat(unmet) };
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
  var inputs = ['cost', 'price', 'target'].map($);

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

  function getShipping() {
    var sel = document.querySelector('input[name="shipping"]:checked');
    return sel ? parseInt(sel.value, 10) : 215;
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
    wait:  { cls: 'verdict-wait',  icon: '判定前', label: '入力してください' },
    buy:   { cls: 'verdict-buy',   icon: '判定の目安', label: '仕入れ候補／基準クリア' },
    check: { cls: 'verdict-check', icon: '判定の目安', label: '要確認／仕入れ基準未達' }
  };

  function update() {
    var v = {
      cost: num($('cost')),
      price: num($('price')),
      shipping: getShipping()
    };
    var target = num($('target'));
    var hasPrice = $('price').value !== '' && v.price > 0;
    var r = calcProfit(v);

    $('r-price').textContent = yen(v.price);
    $('r-fee').textContent = '−' + yen(r.fee);
    $('r-cost').textContent = '−' + yen(v.cost);
    $('r-shipping').textContent = '−' + yen(v.shipping);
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
    document.querySelectorAll('.choices input').forEach(function (el) { el.checked = el.hasAttribute('data-default'); });
    document.querySelectorAll('.help.open').forEach(function (el) { el.classList.remove('open'); });
    document.querySelectorAll('.help-btn').forEach(function (el) { el.setAttribute('aria-expanded', 'false'); });
    update();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  buildChecks();
  inputs.forEach(function (el) { el.addEventListener('input', update); });
  document.querySelectorAll('input[name="shipping"]').forEach(function (el) { el.addEventListener('change', update); });
  $('reset').addEventListener('click', reset);
  update();
})();
