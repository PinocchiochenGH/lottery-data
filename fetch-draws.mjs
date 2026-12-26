import fs from 'node:fs';

const BASE = 'https://api.taiwanlottery.com/TLCAPIWeB/Lottery/';
const START_YEAR = 2025;

const GAMES = [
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

const sleep = ms => new Promise(r => setTimeout(r, ms));

const now = new Date();
const months = [];

for (let y = START_YEAR; y <= now.getFullYear(); y++) {
  const last = y === now.getFullYear() ? now.getMonth() + 1 : 12;
  for (let m = 1; m <= last; m++) {
    months.push(`${y}-${String(m).padStart(2, '0')}`);
  }
}

const out = [];

for (const cfg of GAMES) {
  for (const month of months) {
    const url = `${BASE}${cfg.endpoint}?period&month=${month}&pageSize=50`;

    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json' }
      });

      if (!res.ok) {
        console.log('HTTP', res.status, url);
        continue;
      }

      const json = await res.json();
      const content = json.content || {};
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

const map = new Map();
out.forEach(d => map.set(d.game + '|' + d.date, d));
const result = [...map.values()].sort((a, b) => a.date.localeCompare(b.date));

console.log('共', result.length, '筆');

if (result.length === 0) {
  process.exit(1);
}

fs.writeFileSync('draws.json', JSON.stringify(result));
