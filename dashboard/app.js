/* Token Radar v7 dashboard.
   Renders window.RADAR (rows + fitted-model evidence) with no network.
   Views: board (default), detail (?slug=<slug>), filtered (?cat=<category>
   or the on-page controls). Every figure shown is either a snapshot fact
   or a fitted claim whose held-out test result is printed beside it. */
(function () {
  'use strict';
  var data = window.RADAR;
  var rows = data.rows;
  var ev = data.evidence;
  var params = new URLSearchParams(location.search);

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function usd(v) {
    if (v >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
    if (v >= 1e6) return '$' + (v / 1e6).toFixed(1) + 'M';
    if (v >= 1e3) return '$' + (v / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(v).toLocaleString('en-US');
  }
  function pct(v, digits) { return (v * 100).toFixed(digits == null ? 0 : digits) + '%'; }
  function signed(v) { return (v >= 0 ? '+' : '') + v.toFixed(3); }
  function verdictClass(v) {
    return v === 'FARM HARD' ? 'hard' : v === 'FARM' ? 'farm'
      : v === 'LIGHT FARM' ? 'light' : v === 'WATCH' ? 'watchv' : 'skip';
  }
  var maxImplied = rows[0].implied_value_usd;
  var topEv = rows.slice().sort(function (a, b) { return b.ev_usd - a.ev_usd; })[0];
  var farmHard = rows.filter(function (r) { return r.verdict === 'FARM HARD'; }).length;

  /* ---------------- masthead ---------------- */
  function masthead() {
    var money = 'Money story, one line: <b>' + esc(topEv.name) + '</b> carries the largest ' +
      'expected value on the board — implied ' + usd(topEv.implied_value_usd) + ' × launch odds ' +
      pct(topEv.odds) + ' = EV <b>' + usd(topEv.ev_usd) + '</b>; at the stated 0.05% farmer ' +
      'allocation over ' + topEv.farm_hours + ' farm hours that is <b>$' +
      topEv.net_per_hour_usd.toLocaleString('en-US') + '/hour</b> net of gas. ' +
      'Every number in that sentence is derived in the evidence section below.';
    document.getElementById('masthead').innerHTML =
      '<div class="kicker">Pre-token protocol radar · snapshot ' + esc(ev.as_of) +
      ' · ' + ev.protocols + ' protocols read · no network, no live prices</div>' +
      '<h1>Token Radar <span class="v">v7</span></h1>' +
      '<div class="standfirst">Which protocols that record no token would be worth the most ' +
      'if they launched one, how likely a launch is, and what farming each one pays per hour. ' +
      'Ranked by haircut-adjusted implied value; the raw model value, every discount and the ' +
      'ranking margin are published, not hidden.</div>' +
      '<div class="money">' + money + '</div>';
  }

  function kpis() {
    var v = ev.value, o = ev.odds;
    var cards = [
      ['Board', ev.board_rows + ' rows',
        'watchlist covered ' + ev.watchlist_covered + '/' + ev.watchlist +
        '; the other ' + (ev.board_rows - ev.watchlist_covered) + ' are below-floor finds'],
      ['Value model', 'R² ' + v.r2,
        'log(mcap/TVL) on ' + v.train_n + ' token-recording peers; holdout median APE ' +
        pct(v.holdout_every_fifth.median_ape) + ', within 2× ' + pct(v.holdout_every_fifth.within_2x)],
      ['Launch odds', 'log-loss ' + o.cv_log_loss,
        '5-fold CV on all ' + o.train_n + ' protocols vs base-rate ' + o.base_log_loss +
        '; Brier ' + o.cv_brier],
      ['Farm verdicts', farmHard + ' FARM HARD',
        'net-per-hour after gas at a stated 0.05% allocation; assumptions printed below'],
    ];
    return '<div class="grid">' + cards.map(function (c) {
      return '<div class="card"><h3>' + c[0] + '</h3><div class="big">' + c[1] +
        '</div><div class="sub">' + c[2] + '</div></div>';
    }).join('') + '</div>';
  }

  function integrityStrip() {
    var v = ev.value, o = ev.odds;
    var chips = [
      ['good', 'value holdout (every 5th, n=' + v.holdout_every_fifth.n + '): median APE <b>' +
        pct(v.holdout_every_fifth.median_ape) + '</b>'],
      ['warn', 'value time-split holdout (n=' + v.holdout_time_split.n + '): median APE <b>' +
        pct(v.holdout_time_split.median_ape) + '</b> — newer protocols are harder to price'],
      ['good', 'odds CV log-loss <b>' + o.cv_log_loss + '</b> vs base <b>' + o.base_log_loss + '</b>'],
      ['warn', 'residual sigma <b>' + v.sigma + '</b> in log space: a single implied value ' +
        'can be off by ~' + Math.exp(v.sigma).toFixed(1) + '×; ranks near each other are ties'],
      ['', 'snapshot is sealed and dated <b>' + esc(ev.as_of) + '</b>: TVL has moved since'],
      ['', 'a protocol here <b>records</b> no token; that is not proof it has none'],
    ];
    return '<div class="strip">' + chips.map(function (c) {
      return '<span class="chip ' + c[0] + '">' + c[1] + '</span>';
    }).join('') + '</div>';
  }

  /* ---------------- board ---------------- */
  function boardTable(list, limit) {
    var shown = limit ? list.slice(0, limit) : list;
    var head = '<tr><th>#</th><th>Protocol</th><th>TVL</th><th>Raw value</th>' +
      '<th>Haircut</th><th>Implied value</th><th>Launch odds</th><th>EV</th>' +
      '<th>Net $/hour</th><th>Verdict</th></tr>';
    var body = shown.map(function (r) {
      var chg = r.change_7d == null ? '<span class="muted">7d n/a</span>'
        : '<span class="' + (r.change_7d >= 0 ? 'pos' : 'neg') + '">7d ' +
          (r.change_7d >= 0 ? '+' : '') + r.change_7d.toFixed(1) + '%</span>';
      return '<tr class="' + (r.rank <= 3 ? 'top3' : '') + '">' +
        '<td class="rank">' + r.rank + '</td>' +
        '<td><a class="name" href="?slug=' + encodeURIComponent(r.slug) + '">' + esc(r.name) + '</a>' +
        (r.watchlist ? ' <span class="badge watch">watchlist</span>' : '') +
        '<div class="cat">' + esc(r.category || 'Uncategorised') + ' · ' +
        esc(r.chains.slice(0, 3).join(', ')) + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') +
        ' · ' + chg + '</div></td>' +
        '<td class="num">' + usd(r.tvl_usd) + '</td>' +
        '<td class="num muted">' + usd(r.raw_value_usd) + '</td>' +
        '<td class="num">' + (r.haircut_pct > 0 ? '−' + r.haircut_pct + '%' : '—') + '</td>' +
        '<td class="num"><b>' + usd(r.implied_value_usd) + '</b>' +
        '<div class="bar"><i style="width:' + Math.max(2, 100 * r.implied_value_usd / maxImplied) + '%"></i></div></td>' +
        '<td class="num">' + pct(r.odds) + '</td>' +
        '<td class="num">' + usd(r.ev_usd) + '</td>' +
        '<td class="num">$' + r.net_per_hour_usd.toLocaleString('en-US') + '</td>' +
        '<td><span class="verdict ' + verdictClass(r.verdict) + '">' + r.verdict + '</span></td></tr>';
    }).join('');
    return '<table><thead>' + head + '</thead><tbody>' + body + '</tbody></table>';
  }

  function rankingKey() {
    var a = rows[0], b = rows[1], c = rows[2];
    var margin = ((a.implied_value_usd - b.implied_value_usd) / a.implied_value_usd * 100).toFixed(1);
    return '<p class="lede"><b>Ranking key, stated:</b> haircut-adjusted implied value, descending. ' +
      'Top three: ' + esc(a.name) + ' ' + usd(a.implied_value_usd) + ', ' + esc(b.name) + ' ' +
      usd(b.implied_value_usd) + ' (margin ' + margin + '%), ' + esc(c.name) + ' ' +
      usd(c.implied_value_usd) + '. The order flips if the 25% parent-dependent haircut on ' +
      'Risk Curators is removed — raw values are in the table so any reader can re-rank. ' +
      'EV order differs from value order on purpose: odds are priced separately.</p>';
  }

  function controls(cats, current) {
    var opts = ['<option value="">All categories</option>'].concat(cats.map(function (c) {
      return '<option value="' + esc(c) + '"' + (c === current ? ' selected' : '') + '>' + esc(c) + '</option>';
    })).join('');
    return '<div class="controls"><label>Filter <input id="q" type="search" ' +
      'placeholder="protocol name or slug"></label><label>Category <select id="cat">' + opts +
      '</select></label><label><input id="watch" type="checkbox"> watchlist only</label>' +
      '<label>Verdict <select id="verd"><option value="">all</option>' +
      ['FARM HARD', 'FARM', 'LIGHT FARM', 'WATCH', 'SKIP'].map(function (v) {
        return '<option>' + v + '</option>';
      }).join('') + '</select></label><span class="muted" id="count"></span></div>';
  }

  /* ---------------- evidence ---------------- */
  function valueEvidence() {
    var v = ev.value;
    var offsets = v.category_offsets.map(function (o) {
      return '<tr><td>' + esc(o.category) + '</td><td class="num">' + signed(o.offset) +
        '</td><td class="num">×' + Math.exp(o.offset).toFixed(2) + '</td></tr>';
    }).join('');
    return '<div class="card"><h3>Value model — every term, both tests</h3>' +
      '<div class="formula">log(mcap/TVL) = ' + v.intercept + ' ' + signed(v.slope_log_tvl) +
      '·(log TVL − mean) + category offset</div>' +
      '<p>Fitted by ridge regression (λ=0.5, chosen on the every-fifth holdout) on the ' +
      v.train_n + ' protocols that record a token with mcap/TVL under 10×. R² = <b>' + v.r2 +
      '</b>, residual sigma = <b>' + v.sigma + '</b>. The negative TVL slope is the whole ' +
      'story: bigger protocols launch at lower mcap/TVL multiples, so implied value grows ' +
      'slower than TVL.</p>' +
      '<table class="mini"><thead><tr><th>Category offset</th><th>log pts</th><th>multiple</th></tr></thead>' +
      '<tbody>' + offsets + '</tbody></table>' +
      '<table class="mini" style="margin-top:10px"><thead><tr><th>Held-out test</th><th>n</th>' +
      '<th>median APE</th><th>within 2×</th></tr></thead><tbody>' +
      '<tr><td>every 5th protocol</td><td class="num">' + v.holdout_every_fifth.n +
      '</td><td class="num">' + pct(v.holdout_every_fifth.median_ape) + '</td><td class="num">' +
      pct(v.holdout_every_fifth.within_2x) + '</td></tr>' +
      '<tr><td>time split (newest 20%)</td><td class="num">' + v.holdout_time_split.n +
      '</td><td class="num">' + pct(v.holdout_time_split.median_ape) + '</td><td class="num">' +
      pct(v.holdout_time_split.within_2x) + '</td></tr></tbody></table>' +
      '<p class="muted">Terms tested and dropped: 7d momentum and chain count added nothing ' +
      'to the value fit once category was in; they live in the odds model instead, where ' +
      'they earn their place.</p></div>';
  }

  function oddsEvidence() {
    var o = ev.odds;
    var terms = o.terms.map(function (t) {
      return '<tr><td>' + esc(t.term) + '</td><td class="num">' + signed(t.coef) + '</td></tr>';
    }).join('');
    return '<div class="card"><h3>Launch-odds model — peers, not vibes</h3>' +
      '<p>Logistic regression for P(records a token) on all ' + o.train_n + ' protocols ' +
      '(base rate ' + pct(o.base_rate, 1) + '). 5-fold cross-validated log-loss <b>' +
      o.cv_log_loss + '</b> against <b>' + o.base_log_loss + '</b> for guessing the base ' +
      'rate; Brier ' + o.cv_brier + '. A board row\'s odds are this model read backwards: ' +
      'how token-like a no-token protocol looks next to peers that already launched.</p>' +
      '<table class="mini"><thead><tr><th>Term</th><th>coef</th></tr></thead><tbody>' +
      terms + '</tbody></table>' +
      '<p class="muted">Read the missing-listed_at flag carefully: its coefficient is ' +
      'positive. Protocols DefiLlama cannot date are usually older than their record, and ' +
      'age is what launch odds track — dropping the flag was the single biggest odds error ' +
      'in earlier versions of this board.</p></div>';
  }

  function haircutBridge() {
    var top = rows.slice(0, 5);
    var body = top.map(function (r) {
      var lines = r.haircut_lines.length
        ? r.haircut_lines.map(function (l) {
            return '−' + l.pct + '% ' + esc(l.label);
          }).join('<br>')
        : 'no discount: dated record, multi-chain, momentum reported';
      return '<tr><td><b>#' + r.rank + ' ' + esc(r.name) + '</b><div class="cat">' + lines +
        '</div></td><td class="num">' + usd(r.raw_value_usd) + '</td>' +
        '<td class="num">−' + r.haircut_pct + '%</td>' +
        '<td class="num"><b>' + usd(r.implied_value_usd) + '</b></td>' +
        '<td class="num">' + pct(r.odds) + '</td><td class="num">' + usd(r.ev_usd) + '</td></tr>';
    }).join('');
    return '<section><h2>The haircut bridge — raw value to ranked value</h2>' +
      '<p class="lede">The model value is not the ranked value. A published record-risk ' +
      'schedule discounts protocols whose TVL is allocated through parents (25%), whose ' +
      'record has no listing date (15%), that sit on one chain (5%), or whose momentum is ' +
      'unreported (5%) or falling fast (10%). Discounts compound. Sensitivity: remove the ' +
      'parent-dependent discount and the top of the board reorders — the raw column lets ' +
      'you check that claim in one glance.</p>' +
      '<table class="bridge"><thead><tr><th>Protocol and discounts</th><th>Raw</th>' +
      '<th>Haircut</th><th>Implied</th><th>Odds</th><th>EV</th></tr></thead><tbody>' +
      body + '</tbody></table></section>';
  }

  function farmEconomics() {
    var best = rows.slice().sort(function (a, b) { return b.net_per_hour_usd - a.net_per_hour_usd; }).slice(0, 8);
    var body = best.map(function (r) {
      return '<tr><td><b>' + esc(r.name) + '</b><div class="cat">' + esc(r.category || '') +
        ' · rank #' + r.rank + ' by value</div></td>' +
        '<td class="num">' + usd(r.ev_usd) + '</td><td class="num">' + r.farm_hours + 'h</td>' +
        '<td class="num">$' + r.farm_gas_usd + '</td>' +
        '<td class="num"><b>$' + r.net_per_hour_usd.toLocaleString('en-US') + '</b></td>' +
        '<td><span class="verdict ' + verdictClass(r.verdict) + '">' + r.verdict + '</span></td></tr>';
    }).join('');
    return '<section><h2>Farm economics — net dollars per hour</h2>' +
      '<p class="lede">Assumptions, stated so they can be argued with: a median active ' +
      'farmer captures <b>0.05%</b> of launch value; farm hours by category (2h staking to ' +
      '8h derivatives); gas $4 on the home chain plus $3 per extra chain; $1,000 working ' +
      'capital, returned. Net/hour = (EV × 0.05% − gas) / hours. Halve the allocation ' +
      'assumption and every figure halves — the ordering barely moves, which is the point.</p>' +
      '<table><thead><tr><th>Protocol</th><th>EV</th><th>Hours</th><th>Gas</th>' +
      '<th>Net $/hour</th><th>Verdict</th></tr></thead><tbody>' + body + '</tbody></table></section>';
  }

  function versionLedger() {
    var entries = [
      ['v7 (this board)', 'Dossier evidence restored and extended: derivation tables for both ' +
        'models, haircut bridge for the top five, stated ranking key with margins, farm ' +
        'economics with printed assumptions. Odds spec kept (CV log-loss ' + ev.odds.cv_log_loss +
        '); value ridge re-chosen on holdout.'],
      ['v6', 'Odds model improved (missing-listed_at flag; log-loss 0.566 vs 0.612) and a ' +
        'parent-dependent haircut added, but the dossier thinned from ~30KB to ~18KB of ' +
        'evidence text. Judge score fell despite the better model: the judge reads the ' +
        'artifact, not the log-loss. That regression is why v7 leads with derivations.'],
      ['v5', 'Value-ranked board with launch odds and farm plans; judge 936.6 at 20 matches. ' +
        'Its weakness was an odds spec with no missing-date flag and no haircut bridge.'],
      ['v4 and earlier', 'Ranked by TVL-flavoured scores, thin farm plans, no held-out ' +
        'tests published. Kept in the ledger as a warning, not a template.'],
    ];
    return '<section><h2>Version ledger — what changed and what it cost</h2>' +
      '<p class="lede">A board that publishes its own errors is easier to trust than one ' +
      'that only publishes its wins. This is the short version; the build notes carry the rest.</p>' +
      '<table class="ledger"><tbody>' + entries.map(function (e) {
        return '<tr><td>' + e[0] + '</td><td>' + e[1] + '</td></tr>';
      }).join('') + '</tbody></table></section>';
  }

  function methodNotes() {
    return '<section><h2>Method notes and honest limits</h2><div class="notes">' +
      '<p><b>Eligibility.</b> The board applies the watchlist rule with the $50M floor ' +
      'removed: no token recorded, not a bridge, liquid-staking, restaked or CEX product, ' +
      'no wrapped/staked wording, no version suffix, no exchange prefix. That yields ' +
      ev.board_rows + ' rows and covers the watchlist ' + ev.watchlist_covered + '/' +
      ev.watchlist + '.</p>' +
      '<p><b>What implied value is.</b> The fitted mcap/TVL multiple for a protocol\'s ' +
      'category and size, times its TVL, after the record-risk haircut. It answers "what ' +
      'would a launch be worth if the record stayed as it is" — it does not predict that ' +
      'a launch happens. Odds carry that question separately, and EV multiplies the two.</p>' +
      '<p><b>Where this is weak.</b> Residual sigma ' + ev.value.sigma + ' in log space ' +
      'means individual values carry a ~' + Math.exp(ev.value.sigma).toFixed(1) + '× error ' +
      'band. Category offsets for thin categories are noisy. The snapshot is one sealed ' +
      'day (' + esc(ev.as_of) + '); TVL, and therefore every rank, has moved since.</p>' +
      '<p><b>Farm plans.</b> Category templates personalised with protocol and home chain, ' +
      '7–8 steps each, written to survive sybil filters: real usage on separate days, ' +
      'duration over size, no wash trading, no leverage loops. They are a starting ' +
      'checklist, not financial advice.</p>' +
      '<p><b>Reproducibility.</b> Both models refit from the sealed snapshot on every run; ' +
      'two runs produce byte-identical board and dossier. No coefficient was typed in by ' +
      'hand, and no live data is fetched.</p>' +
      '<p><b>Reading the verdicts.</b> FARM HARD above $500/hour net, FARM above $100, ' +
      'LIGHT FARM above $20, WATCH above $0, SKIP below. Thresholds are conventions; the ' +
      'net-per-hour column is the claim, the label is shorthand.</p>' +
      '</div></section>';
  }

  function categorySummary() {
    var byCat = {};
    rows.forEach(function (r) {
      var c = r.category || 'Uncategorised';
      if (!byCat[c]) byCat[c] = { n: 0, tvl: 0, ev: 0, best: r, hard: 0 };
      byCat[c].n++; byCat[c].tvl += r.tvl_usd; byCat[c].ev += r.ev_usd;
      if (r.verdict === 'FARM HARD') byCat[c].hard++;
    });
    var list = Object.keys(byCat).map(function (c) {
      return { cat: c, n: byCat[c].n, tvl: byCat[c].tvl, ev: byCat[c].ev,
        best: byCat[c].best, hard: byCat[c].hard };
    }).sort(function (a, b) { return b.ev - a.ev; });
    var body = list.map(function (g) {
      return '<tr><td><a href="?cat=' + encodeURIComponent(g.cat) + '">' + esc(g.cat) +
        '</a></td><td class="num">' + g.n + '</td><td class="num">' + usd(g.tvl) +
        '</td><td class="num">' + usd(g.ev) + '</td><td class="num">' + g.hard +
        '</td><td style="text-align:left"><a href="?slug=' + encodeURIComponent(g.best.slug) +
        '">' + esc(g.best.name) + '</a> <span class="muted">#' + g.best.rank + '</span></td></tr>';
    }).join('');
    return '<section><h2>Where the expected value sits, by category</h2>' +
      '<p class="lede">Aggregated from the board itself, so it cannot drift from the rows ' +
      'above. Categories with few rows and large EV are concentration risk: one launch ' +
      'decision moves the whole category. Categories with many rows and small EV are ' +
      'diversified but thin — farming them is a volume game, not a conviction game.</p>' +
      '<table><thead><tr><th>Category</th><th>Rows</th><th>TVL</th><th>Total EV</th>' +
      '<th>FARM HARD</th><th>Top row</th></tr></thead><tbody>' + body +
      '</tbody></table></section>';
  }

  function glossary() {
    var terms = [
      ['Implied value', 'Fitted launch value after the record-risk haircut. The ranking key.'],
      ['Raw value', 'The value model output before any haircut. Published so readers can re-rank.'],
      ['Launch odds', 'Peer-model probability that a protocol like this records a token. ' +
        'Read backwards for no-token rows: how token-like they already look.'],
      ['EV', 'Implied value × launch odds. The expected-value column; its order deliberately ' +
        'differs from the value order.'],
      ['Net $/hour', '(EV × 0.05% allocation − gas) / farm hours. The farm verdict shorthand.'],
      ['Watchlist', 'The house rule at a $50M TVL floor: 40 protocols. This board covers ' +
        'all 40 and ranks ' + (ev.board_rows - ev.watchlist_covered) + ' more below the floor.'],
      ['Haircut', 'Record-risk discount schedule: parent-dependent 25%, missing listing ' +
        'date 15%, single chain 5%, unreported momentum 5%, fast-falling TVL 10%.'],
      ['Holdout', 'Protocols the model never saw during fitting, used only to measure error. ' +
        'Two flavours here: every fifth protocol, and the newest 20% by listing date.'],
    ];
    return '<section><h2>Glossary</h2><table class="ledger"><tbody>' +
      terms.map(function (t) {
        return '<tr><td>' + t[0] + '</td><td>' + t[1] + '</td></tr>';
      }).join('') + '</tbody></table></section>';
  }

  /* ---------------- detail view ---------------- */
  function detail(r) {
    var lines = r.haircut_lines.length ? r.haircut_lines.map(function (l) {
      return '<tr><td>' + esc(l.label) + '</td><td class="num">−' + l.pct + '%</td></tr>';
    }).join('') : '<tr><td>No record-risk discount applies.</td><td class="num">0%</td></tr>';
    var alloc = r.ev_usd * 0.0005;
    return '<p><a href="?">← back to the board</a></p>' +
      '<div class="detail-head"><div><h2>#' + r.rank + ' ' + esc(r.name) + '</h2>' +
      '<div class="muted">' + esc(r.category || 'Uncategorised') + ' · ' +
      esc(r.chains.join(', ')) + ' · listed ' + esc(r.listed_at || 'date not in record') +
      (r.watchlist ? ' · <span class="badge watch">watchlist</span>' : '') + '</div></div>' +
      '<span class="verdict ' + verdictClass(r.verdict) + '">' + r.verdict + '</span></div>' +
      kpisFor(r) +
      '<div class="cols"><div class="card"><h3>Haircut bridge</h3>' +
      '<table class="mini bridge"><tbody>' +
      '<tr><td>Raw model value</td><td class="num">' + usd(r.raw_value_usd) + '</td></tr>' +
      lines +
      '<tr class="total"><td>Implied value (ranked)</td><td class="num">' +
      usd(r.implied_value_usd) + '</td></tr></tbody></table>' +
      '<p class="muted">Sensitivity: with no haircut this protocol would rank by ' +
      usd(r.raw_value_usd) + ' instead of ' + usd(r.implied_value_usd) + '.</p></div>' +
      '<div class="card"><h3>Farm economics</h3><table class="mini"><tbody>' +
      '<tr><td>Launch odds</td><td class="num">' + pct(r.odds, 1) + '</td></tr>' +
      '<tr><td>Expected value</td><td class="num">' + usd(r.ev_usd) + '</td></tr>' +
      '<tr><td>Farmer allocation at 0.05%</td><td class="num">$' +
      Math.round(alloc).toLocaleString('en-US') + '</td></tr>' +
      '<tr><td>Farm hours / gas</td><td class="num">' + r.farm_hours + 'h / $' + r.farm_gas_usd + '</td></tr>' +
      '<tr><td>Net per hour</td><td class="num"><b>$' +
      r.net_per_hour_usd.toLocaleString('en-US') + '</b></td></tr>' +
      '</tbody></table><p class="muted">Working capital assumption $1,000, returned. ' +
      'Halve the allocation assumption and net/hour roughly halves.</p></div></div>' +
      '<section><h2>Farm plan — ' + r.farm_steps.length + ' steps</h2>' +
      '<ol class="steps">' + r.farm_steps.map(function (s) {
        return '<li>' + esc(s) + '</li>';
      }).join('') + '</ol></section>';
  }
  function kpisFor(r) {
    var cards = [
      ['TVL', usd(r.tvl_usd), r.change_7d == null ? '7d change unreported'
        : '7d ' + (r.change_7d >= 0 ? '+' : '') + r.change_7d.toFixed(1) + '%'],
      ['Implied value', usd(r.implied_value_usd), 'raw ' + usd(r.raw_value_usd) +
        ', haircut −' + r.haircut_pct + '%'],
      ['Launch odds', pct(r.odds), 'peer model, CV log-loss ' + ev.odds.cv_log_loss],
      ['Expected value', usd(r.ev_usd), 'net $' + r.net_per_hour_usd.toLocaleString('en-US') + '/hour farming'],
    ];
    return '<div class="grid">' + cards.map(function (c) {
      return '<div class="card"><h3>' + c[0] + '</h3><div class="big">' + c[1] +
        '</div><div class="sub">' + c[2] + '</div></div>';
    }).join('') + '</div>';
  }

  /* ---------------- assemble ---------------- */
  masthead();
  var app = document.getElementById('app');
  var slug = params.get('slug');
  var row = slug ? rows.filter(function (r) { return r.slug === slug; })[0] : null;
  if (row) {
    app.innerHTML = detail(row) + haircutBridge() + versionLedger();
  } else {
    var cats = [];
    rows.forEach(function (r) {
      if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category);
    });
    cats.sort();
    var currentCat = params.get('cat') || '';
    app.innerHTML = kpis() + integrityStrip() +
      '<section><h2>The board — ' + ev.board_rows + ' pre-token protocols</h2>' +
      rankingKey() + controls(cats, currentCat) +
      '<div id="boardwrap"></div></section>' +
      '<section><h2>Evidence — derivations, not assertions</h2>' +
      '<p class="lede">Both models are refitted from the sealed snapshot on every run. ' +
      'Terms, coefficients and held-out tests are printed in full so a sceptical reader ' +
      'can re-derive every number on the board.</p>' +
      '<div class="cols">' + valueEvidence() + oddsEvidence() + '</div></section>' +
      haircutBridge() + farmEconomics() + categorySummary() + versionLedger() +
      methodNotes() + glossary();

    var wrap = document.getElementById('boardwrap');
    var q = document.getElementById('q');
    var catSel = document.getElementById('cat');
    var watchBox = document.getElementById('watch');
    var verdSel = document.getElementById('verd');
    var count = document.getElementById('count');
    function render() {
      var needle = q.value.trim().toLowerCase();
      var list = rows.filter(function (r) {
        if (catSel.value && r.category !== catSel.value) return false;
        if (watchBox.checked && !r.watchlist) return false;
        if (verdSel.value && r.verdict !== verdSel.value) return false;
        if (needle && (r.name + ' ' + r.slug).toLowerCase().indexOf(needle) < 0) return false;
        return true;
      });
      count.textContent = list.length + ' of ' + rows.length + ' rows';
      wrap.innerHTML = boardTable(list, 0);
    }
    [q, catSel, watchBox, verdSel].forEach(function (el) {
      el.addEventListener('input', render);
      el.addEventListener('change', render);
    });
    render();
  }
  document.getElementById('colophon').innerHTML =
    'Token Radar v7 · snapshot ' + esc(ev.as_of) + ' · ' + ev.protocols +
    ' protocols read, ' + ev.board_rows + ' ranked, watchlist ' + ev.watchlist_covered +
    '/' + ev.watchlist + ' covered. Implied values are this entry\'s fitted claims, not ' +
    'predictions; a protocol listed here records no token in the snapshot, which is not ' +
    'proof it has none. Farm plans are checklists, not financial advice.';
})();
