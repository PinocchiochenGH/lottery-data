import fs from 'node:fs';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const START_YEAR = 2025;
const NOW = new Date();

async function get(url, extra = {}) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, 'Accept-Language': 'zh-TW,zh;q=0.9', ...extra }
  });
  const text = await res.text();
  return { ok: res.ok, status: res.status, text };
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const pad2 = v => String(v).padStart(2, '0');

/* ---------- 來源1：官方API ---------- */

const OFFICIAL = 'https://api.taiwanlottery.com/TLCAPIWeB/Lottery/';

const OFFICIAL_GAMES = [
  {
    game: '威力彩', endpoint: 'SuperLotto638Result', normal: 6,
    keys: ['super638JackpotAssign', 'super638SecondAssign', 'super638ThirdAssign',
      'super638FourthAssign', 'super638FifthAssign', 'super638SixthAssign',
      'super638SeventhAssign', 'super638EighthAssign', 'super638NinthAssign',
      'super638NormalAssign']
  },
  {
    game: '大樂透', endpoint: 'Lotto649Result', normal: 6,
    keys: ['jackpotAssign', 'secondAssign', 'thirdAssign', 'fourthAssign',
      'fifthAssign', 'sixthAssign', 'seventhAssign', 'normalAssign']
  },
  {
    game: '今彩539', endpoint: 'Daily539Result', normal: 5,
    keys: ['d539JackpotAssign', 'd539SecondAssign', 'd539ThirdAssign', 'd539FourthAssign']
  }
];

const OFFICIAL_HEADERS = {
  'Accept': 'application/json, text/plain, */*',
  'Origin': 'https://www.taiwanlottery.com',
  'Referer': 'https://www.taiwanlottery.com/'
};

async function fetchOfficial() {
  const months = [];
  for (let y = START_YEAR; y <= NOW.getFullYear(); y++) {
    const last = y === NOW.getFullYear() ? NOW.getMonth() + 1 : 12;
    for (let m = 1; m <= last; m++) months.push(`${y}-${pad2(m)}`);
  }

  const probeUrl =
    `${OFFICIAL}Lotto649Result?period&month=${months[months.length - 1]}&pageSize=50`;
  const probe = await get(probeUrl, OFFICIAL_HEADERS);

  if (!probe.ok) {
    console.log('官方API探測失敗 HTTP', probe.status, probe.text.substring(0, 200));
    return [];
  }

  const out = [];

  for (const cfg of OFFICIAL_GAMES) {
    for (const month of months) {
      const url = `${OFFICIAL}${cfg.endpoint}?period&month=${month}&pageSize=50`;
      try {
        const r = await get(url, OFFICIAL_HEADERS);
        if (!r.ok) { console.log('HTTP', r.status, url); continue; }

        const content = JSON.parse(r.text).content || {};
        const list = Object.values(content).find(Array.isArray) || [];

        for (const rec of list) {
          const nums = rec.drawNumberSize || [];
          if (nums.length < cfg.normal) continue;

          const prizes = [];
          for (let k = 0; k < 10; k++) {
            const a = cfg.keys[k] ? rec[cfg.keys[k]] : null;
            prizes.push(a ? Number(a.perPrize) || 0 : 0);
          }

          out.push({
            game: cfg.game,
            issue: String(rec.period),
            date: String(rec.lotteryDate).substring(0, 10),
            numbers: nums.slice(0, cfg.normal),
            special: cfg.game === '今彩539' ? '' : (nums[cfg.normal] ?? ''),
            prizes
          });
        }
      } catch (e) {
        console.log('錯誤', url, e.message);
      }
      await sleep(300);
    }
  }

  return out;
}

/* ---------- 來源2：奧索網站 ---------- */

function defaultPrizes(game) {
  if (game === '威力彩') return [0, 0, 150000, 20000, 4000, 800, 400, 200, 100, 100];
  if (game === '大樂透') return [0, 0, 0, 20000, 2000, 1000, 400, 400, 0, 0];
  if (game === '今彩539') return [8000000, 20000, 300, 50, 0, 0, 0, 0, 0, 0];
  return new Array(10).fill(0);
}

function parsePrizeAmounts(block) {
  const i = block.indexOf('獎金分配');
  if (i < 0) return [];
  const m = block.substring(i, i + 1200).match(/\$\s*[\d,]+/g);
  if (!m) return [];
  return m.map(v => Number(v.replace('$', '').replace(/,/g, '')));
}

function parseHistoryPage(html, game) {
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();

  const regex = /(\d{9})\s+(\d{4})-(\d{1,2})-(\d{1,2})/g;
  const matches = [];
  let m;

  while ((m = regex.exec(text)) !== null) {
    matches.push({
      issue: m[1],
      date: `${m[2]}-${pad2(m[3])}-${pad2(m[4])}`,
      index: m.index
    });
  }

  const normalCount = game === '今彩539' ? 5 : 6;
  const result = [];

  matches.forEach((cur, i) => {
    const next = matches[i + 1];
    const block = text.substring(cur.index, next ? next.index : cur.index + 3000);
    const ni = block.indexOf('大小順序');
    if (ni < 0) return;

    const section = block.substring(ni, ni + 350);
    const found = section.match(/(?<!\d)(0?[1-9]|[1-4]\d)(?!\d)/g);
    if (!found) return;

    const numbers = found.map(Number).filter(v => v >= 1 && v <= 49);
    if (numbers.length < normalCount) return;

    const defaults = defaultPrizes(game);
    const source = parsePrizeAmounts(block);

    result.push({
      game,
      issue: cur.issue,
      date: cur.date,
      numbers: numbers.slice(0, normalCount),
      special: game === '今彩539' ? '' : (numbers[normalCount] ?? ''),
      prizes: defaults.map((v, k) => source[k] || v)
    });
  });

  return result;
}

async function fetchAuzo() {
  const out = [];

  for (let y = START_YEAR; y <= NOW.getFullYear(); y++) {
    const sources = [
      { game: '威力彩', url: `https://lotto.auzo.tw/power/list_${y}_all.html` },
      { game: '大樂透', url: `https://lotto.auzo.tw/biglotto/list_${y}_all.html` },
      { game: '今彩539', url: `https://lotto.auzo.tw/daily539/list_${y}.html` }
    ];

    for (const s of sources) {
      try {
        const r = await get(s.url);
        if (!r.ok) {
          console.log('奧索 HTTP', r.status, s.url, r.text.substring(0, 150));
          continue;
        }
        const draws = parseHistoryPage(r.text, s.game);
        console.log('奧索', s.game, y, '解析', draws.length, '筆');
        out.push(...draws);
      } catch (e) {
        console.log('錯誤', s.url, e.message);
      }
      await sleep(800);
    }
  }

  return out;
}

/* ---------- 主流程 ---------- */

let draws = await fetchOfficial();
console.log('官方API取得', draws.length, '筆');

if (draws.length === 0) {
  draws = await fetchAuzo();
  console.log('奧索取得', draws.length, '筆');
}

const map = new Map();
draws.forEach(d => map.set(d.game + '|' + d.date, d));
const result = [...map.values()].sort((a, b) => a.date.localeCompare(b.date));

console.log('共', result.length, '筆');

if (result.length === 0) {
  process.exit(1);
}

fs.writeFileSync('draws.json', JSON.stringify(result));
