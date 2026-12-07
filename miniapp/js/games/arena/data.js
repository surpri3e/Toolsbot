// Card catalogue, progression tables, missions and the fa/en dictionary for RavenGuard Arena.
export const RARITY = { common: { c: '#8fb4d8', w: 70, fa: 'معمولی', en: 'Common' }, rare: { c: '#ffa23a', w: 22, fa: 'کمیاب', en: 'Rare' }, epic: { c: '#c06bff', w: 7, fa: 'حماسی', en: 'Epic' }, legendary: { c: '#ffe14a', w: 1, fa: 'افسانه‌ای', en: 'Legendary' } };
export const GROUPS = { ground: { fa: 'زمینی', en: 'Ground' }, air: { fa: 'هوایی', en: 'Air' }, spell: { fa: 'طلسم', en: 'Spell' }, building: { fa: 'ساختمان', en: 'Building' } };
// t: what it can hit -> 'g' ground only, 'a' ground+air, 'b' buildings/towers only
const U = (o) => ({ count: 1, as: 1, splash: 0, ...o });
export const CARDS = {
  knight:      U({ g: 'ground', r: 'common', cost: 3, hp: 650, dmg: 80, as: 1.1, spd: 42, range: 20, t: 'g', fa: 'شوالیه', en: 'Knight', d_fa: 'سرباز متعادل و محکم', d_en: 'Sturdy all-rounder' }),
  archer:      U({ g: 'ground', r: 'common', cost: 3, hp: 140, dmg: 36, as: 1.0, spd: 42, range: 100, t: 'a', count: 2, fa: 'کماندار', en: 'Archer', d_fa: 'دو تیرانداز از دور، هوایی را هم می‌زند', d_en: 'Two ranged shooters, hit air' }),
  golem:       U({ g: 'ground', r: 'rare', cost: 5, hp: 2100, dmg: 120, as: 1.8, spd: 22, range: 24, t: 'b', fa: 'غول سنگی', en: 'Stone Giant', d_fa: 'کند و غول‌پیکر؛ فقط برج و ساختمان می‌زند', d_en: 'Slow tank, only hits buildings' }),
  goblin:      U({ g: 'ground', r: 'common', cost: 2, hp: 80, dmg: 30, as: 0.9, spd: 78, range: 16, t: 'g', count: 3, fa: 'گابلین', en: 'Goblin', d_fa: 'سه گابلین سریع', d_en: 'Three fast goblins' }),
  skeleton:    U({ g: 'ground', r: 'common', cost: 1, hp: 95, dmg: 42, as: 0.9, spd: 64, range: 16, t: 'g', fa: 'اسکلت جنگجو', en: 'Skeleton Warrior', d_fa: 'ارزان و تیز', d_en: 'Cheap and quick' }),
  darkknight:  U({ g: 'ground', r: 'epic', cost: 4, hp: 900, dmg: 140, as: 1.3, spd: 38, range: 22, t: 'g', splash: 26, fa: 'شوالیه تاریک', en: 'Dark Knight', d_fa: 'ضربهٔ منطقه‌ای سنگین', d_en: 'Heavy area strikes' }),
  bomber:      U({ g: 'ground', r: 'common', cost: 3, hp: 160, dmg: 120, as: 1.8, spd: 42, range: 90, t: 'g', splash: 30, fa: 'بمب‌انداز', en: 'Bomber', d_fa: 'بمب پرتاب می‌کند (منطقه‌ای، زمینی)', d_en: 'Lobs splash bombs at ground' }),
  icewarrior:  U({ g: 'ground', r: 'rare', cost: 3, hp: 280, dmg: 45, as: 1.2, spd: 44, range: 72, t: 'a', fa: 'جنگجوی یخی', en: 'Ice Warrior', d_fa: 'دشمن را کند می‌کند', d_en: 'Slows what it hits', slow: 1.4 }),
  armored:     U({ g: 'ground', r: 'rare', cost: 4, hp: 1100, dmg: 70, as: 1.2, spd: 36, range: 20, t: 'g', armor: 0.3, fa: 'سرباز زره‌دار', en: 'Armored Soldier', d_fa: '۳۰٪ کاهش آسیب', d_en: 'Takes 30% less damage' }),
  warriorking: U({ g: 'ground', r: 'legendary', cost: 5, hp: 1300, dmg: 165, as: 1.4, spd: 40, range: 24, t: 'g', splash: 28, charge: 1, fa: 'شاه جنگجو', en: 'Warrior King', d_fa: 'با دویدن شارژ می‌شود و ضربه اول دو برابر است', d_en: 'Charges for a double first hit' }),
  firewizard:  U({ g: 'ground', r: 'epic', cost: 4, hp: 320, dmg: 100, as: 1.5, spd: 40, range: 95, t: 'a', splash: 34, fa: 'جادوگر آتش', en: 'Fire Wizard', d_fa: 'گلوله آتشِ منطقه‌ای', d_en: 'Area fire blasts' }),
  dragon:      U({ g: 'air', r: 'epic', cost: 4, hp: 520, dmg: 65, as: 1.4, spd: 46, range: 66, t: 'a', splash: 28, fly: 1, fa: 'اژدهای سبز', en: 'Green Dragon', d_fa: 'پرنده با نفس آتشین', d_en: 'Flying fire breather' }),
  bats:        U({ g: 'air', r: 'common', cost: 2, hp: 65, dmg: 24, as: 0.8, spd: 88, range: 16, t: 'a', count: 3, fly: 1, fa: 'خفاش‌ها', en: 'Bats', d_fa: 'سه خفاش بسیار سریع', d_en: 'Three very fast bats' }),
  phoenix:     U({ g: 'air', r: 'legendary', cost: 4, hp: 600, dmg: 90, as: 1.3, spd: 50, range: 52, t: 'a', splash: 30, fly: 1, revive: 1, fa: 'ققنوس', en: 'Phoenix', d_fa: 'یک بار از خاکستر برمی‌خیزد', d_en: 'Rises once from its ashes' }),
  fairy:       U({ g: 'air', r: 'rare', cost: 3, hp: 200, dmg: 22, as: 0.9, spd: 56, range: 80, t: 'a', fly: 1, heal: 40, fa: 'پری شفابخش', en: 'Healer Fairy', d_fa: 'هم می‌زند هم یاران نزدیک را درمان می‌کند', d_en: 'Shoots and heals nearby allies' }),
  gargoyle:    U({ g: 'air', r: 'common', cost: 3, hp: 380, dmg: 55, as: 1.0, spd: 58, range: 18, t: 'a', fly: 1, fa: 'گارگویل', en: 'Gargoyle', d_fa: 'پرندهٔ زرهی و تند', d_en: 'Tough, fast flyer' }),
  fireball:    U({ g: 'spell', r: 'rare', cost: 4, dmg: 330, radius: 54, towerK: 0.35, fa: 'گلوله آتش', en: 'Fireball', d_fa: 'انفجار آتشین منطقه‌ای', d_en: 'Area explosion' }),
  arrows:      U({ g: 'spell', r: 'common', cost: 3, dmg: 150, radius: 70, towerK: 0.35, fa: 'تیرباران', en: 'Arrow Rain', d_fa: 'سه موج تیر روی منطقه', d_en: 'Three volleys over an area' }),
  lightning:   U({ g: 'spell', r: 'epic', cost: 5, dmg: 420, radius: 72, towerK: 0.4, hits: 3, fa: 'صاعقه', en: 'Lightning', d_fa: 'قوی‌ترین ۳ هدف را می‌زند و بی‌حرکت می‌کند', d_en: 'Strikes the 3 strongest and stuns' }),
  freeze:      U({ g: 'spell', r: 'epic', cost: 4, dmg: 40, radius: 58, towerK: 0.5, freeze: 3.6, fa: 'انجماد', en: 'Freeze', d_fa: 'همه را یخ می‌زند', d_en: 'Freezes everything in range' }),
  cannon:      U({ g: 'building', r: 'common', cost: 3, hp: 640, dmg: 92, as: 0.9, range: 104, t: 'g', life: 30, fa: 'توپ دفاعی', en: 'Cannon', d_fa: 'ساختمان ضدزمینی', d_en: 'Anti-ground building' }),
  archertower: U({ g: 'building', r: 'rare', cost: 4, hp: 700, dmg: 42, as: 0.8, range: 122, t: 'a', life: 34, fa: 'برج کمان', en: 'Archer Tower', d_fa: 'برج تیراندازی، هوایی را هم می‌زند', d_en: 'Shoots ground and air' }),
  bombtower:   U({ g: 'building', r: 'epic', cost: 4, hp: 760, dmg: 115, as: 1.6, range: 92, t: 'g', splash: 30, life: 30, fa: 'برج بمب', en: 'Bomb Tower', d_fa: 'بمب منطقه‌ای روی زمینی‌ها', d_en: 'Splash bombs at ground' }),
  barracks:    U({ g: 'building', r: 'rare', cost: 5, hp: 950, dmg: 0, as: 4.5, range: 0, t: 'g', life: 40, spawns: 'skeleton', fa: 'سربازخانه', en: 'Barracks', d_fa: 'هر ۴٫۵ ثانیه یک اسکلت می‌سازد', d_en: 'Spawns a skeleton every 4.5s' }),
};
export const IDS = Object.keys(CARDS);
export const STARTER = ['knight', 'archer', 'goblin', 'skeleton', 'bats', 'bomber', 'cannon', 'fireball'];
export const MAXLV = 9;
export const lvMul = (lv) => Math.pow(1.1, lv - 1);
export const upNeed = (lv) => [2, 4, 10, 20, 40, 80, 160, 320][lv - 1] ?? 0;      // copies to go from lv -> lv+1
export const upCoins = (lv) => [20, 50, 150, 400, 1000, 2000, 4000, 8000][lv - 1] ?? 0;
export const xpFor = (lv) => 50 * (lv - 1) * (lv - 1) + 40 * (lv - 1);
export const levelOf = (xp) => { let l = 1; while (xp >= xpFor(l + 1) && l < 40) l++; return l; };
export const ARENAS = [
  { at: 0, fa: 'اردوگاه تمرین', en: 'Training Camp' }, { at: 300, fa: 'جنگل زمرد', en: 'Emerald Forest' }, { at: 700, fa: 'دره اژدها', en: 'Dragon Valley' },
  { at: 1200, fa: 'قلهٔ یخی', en: 'Frost Peak' }, { at: 1900, fa: 'قلعهٔ سلطنتی', en: 'Royal Keep' }, { at: 2800, fa: 'تالار افسانه‌ها', en: 'Hall of Legends' },
];
export const arenaOf = (tr) => { let a = 0; ARENAS.forEach((x, i) => { if (tr >= x.at) a = i; }); return a; };
export const CHESTS = {
  wood:   { fa: 'صندوق چوبی', en: 'Wooden Chest', time: 180, cards: [3, 5], coins: [40, 90], gems: [0, 0], rare: 0.12, price: 25 },
  silver: { fa: 'صندوق نقره‌ای', en: 'Silver Chest', time: 900, cards: [6, 9], coins: [120, 220], gems: [0, 2], rare: 0.3, price: 70 },
  gold:   { fa: 'صندوق طلایی', en: 'Golden Chest', time: 3600, cards: [10, 15], coins: [300, 520], gems: [1, 5], rare: 0.55, price: 170 },
  magic:  { fa: 'صندوق جادویی', en: 'Magic Chest', time: 10800, cards: [18, 26], coins: [700, 1100], gems: [6, 14], rare: 0.85, price: 420 },
};
export const gemsToOpen = (ms) => Math.max(1, Math.ceil(ms / 60000 / 10));
export const MISSIONS = [
  { k: 'play', need: 3, coins: 80, gems: 0, fa: '۳ نبرد انجام بده', en: 'Play 3 battles' },
  { k: 'win', need: 2, coins: 120, gems: 2, fa: '۲ نبرد را ببر', en: 'Win 2 battles' },
  { k: 'deploy', need: 25, coins: 70, gems: 0, fa: '۲۵ کارت روی زمین بگذار', en: 'Deploy 25 cards' },
  { k: 'towers', need: 4, coins: 110, gems: 1, fa: '۴ برج دشمن را خراب کن', en: 'Destroy 4 towers' },
  { k: 'spell', need: 5, coins: 90, gems: 0, fa: '۵ طلسم بزن', en: 'Cast 5 spells' },
  { k: 'air', need: 6, coins: 90, gems: 0, fa: '۶ کارت هوایی بگذار', en: 'Deploy 6 air cards' },
  { k: 'crowns', need: 5, coins: 100, gems: 1, fa: '۵ تاج بگیر', en: 'Earn 5 crowns' },
];
export const BOTS = [['ربات رِیون', 'Raven Bot'], ['ربات آذرخش', 'Thunder Bot'], ['ربات شبگرد', 'Night Bot'], ['ربات توفان', 'Storm Bot'], ['ربات سنگ‌شکن', 'Rockbreaker Bot'], ['ربات اژدهاکُش', 'Drakeslayer Bot']];

const FA = {
  app: 'آرنا رِیون‌گارد', login: 'ورود به آرنا', welcome: 'خوش آمدی', tagline: 'نبرد زنده با کارت‌ها و برج‌ها', play: 'شروع', battle: 'نبرد', shop: 'فروشگاه', cards: 'کارت‌ها', rank: 'رتبه', profile: 'پروفایل',
  trophies: 'جام', coins: 'سکه', gems: 'جواهر', level: 'سطح', deck: 'ددک نبرد', collection: 'مجموعه', upgrade: 'ارتقا', use: 'استفاده', locked: 'قفل', owned: 'دارم', max: 'حداکثر',
  need_cards: 'کارت کم است', need_coins: 'سکه کم است', need_gems: 'جواهر کم است', deck_full: 'ددک پر است', deck_min: 'ددک باید ۸ کارت داشته باشد', in_deck: 'در ددک',
  chests: 'صندوق‌ها', empty_slot: 'جای خالی', unlock: 'شروع باز شدن', opening: 'در حال باز شدن', ready: 'آماده', open: 'باز کن', instant: 'باز کردن فوری', collect: 'دریافت', claimed: 'گرفته شد', tap_open: 'برای باز کردن لمس کن',
  missions: 'مأموریت‌های روزانه', history: 'تاریخچه نبردها', settings: 'تنظیمات', language: 'زبان', sound: 'صدا', on: 'روشن', off: 'خاموش', name: 'نام', reset: 'پاک کردن پیشرفت', reset_q: 'همهٔ پیشرفت پاک شود؟', yes: 'بله', no: 'نه',
  searching: 'در حال یافتن حریف…', vs: 'در برابر', ready_go: 'آماده!', go: 'شروع!', victory: 'پیروزی!', defeat: 'شکست', draw: 'مساوی', crowns: 'تاج', rematch: 'نبرد دوباره', home: 'خانه', rewards: 'پاداش‌ها', xp: 'تجربه', chest_won: 'صندوق جدید', chest_full: 'جای صندوق خالی نبود',
  daily_offers: 'پیشنهاد امروز', buy: 'خرید', bought: 'خریده شد', coin_pack: 'بستهٔ سکه', chest_shop: 'صندوق‌ها', top_players: 'برترین بازیکنان', offline_rank: 'جدول سراسری در دسترس نیست؛ لیگ خودت را ببین', your_rank: 'رتبهٔ تو', league: 'لیگ',
  played: 'نبرد', won: 'برد', towers: 'برج خرابی', best: 'بیشترین جام', win_rate: 'نرخ برد', no_hist: 'هنوز نبردی نکرده‌ای', exit: 'خروج', pause: 'توقف', resume: 'ادامه', leave: 'تسلیم', leave_q: 'نبرد را رها می‌کنی؟ حساب می‌شود باخته‌ای.',
  elixir: 'اکسیر', cost: 'هزینه', hp: 'جان', dmg: 'حمله', speed: 'سرعت', range: 'برد', target: 'هدف', rarity: 'کمیابی', count: 'تعداد', life: 'عمر', up_to: 'ارتقا به سطح', t_g: 'زمینی', t_a: 'زمینی و هوایی', t_b: 'ساختمان‌ها', t_s: 'منطقه‌ای', tip_deploy: 'کارت را بکش و روی زمین خودت رها کن', tip_spell: 'طلسم را هرجا بخواهی بزن', next: 'بعدی', new_card: 'کارت جدید!', level_up: 'سطح جدید!', lv_reward: 'جایزهٔ سطح', ok: 'باشه', back: 'بازگشت', close: 'بستن', tutorial: 'کارت را بکش روی زمین خودت و اکسیرت را مدیریت کن؛ برج شاه دشمن را بشکن!', overtime: 'پایان زمان', bot: 'ربات', tower_k: 'شاه',
};
const EN = {
  app: 'RavenGuard Arena', login: 'Enter the Arena', welcome: 'Welcome', tagline: 'Real-time card and tower battles', play: 'Start', battle: 'Battle', shop: 'Shop', cards: 'Cards', rank: 'Rank', profile: 'Profile',
  trophies: 'Trophies', coins: 'Coins', gems: 'Gems', level: 'Level', deck: 'Battle Deck', collection: 'Collection', upgrade: 'Upgrade', use: 'Use', locked: 'Locked', owned: 'Owned', max: 'MAX',
  need_cards: 'Not enough cards', need_coins: 'Not enough coins', need_gems: 'Not enough gems', deck_full: 'Deck is full', deck_min: 'Deck needs 8 cards', in_deck: 'In deck',
  chests: 'Chests', empty_slot: 'Empty slot', unlock: 'Start unlocking', opening: 'Unlocking', ready: 'Ready', open: 'Open', instant: 'Open now', collect: 'Collect', claimed: 'Claimed', tap_open: 'Tap to open',
  missions: 'Daily Missions', history: 'Battle History', settings: 'Settings', language: 'Language', sound: 'Sound', on: 'On', off: 'Off', name: 'Name', reset: 'Reset progress', reset_q: 'Erase all progress?', yes: 'Yes', no: 'No',
  searching: 'Finding opponent…', vs: 'VS', ready_go: 'Ready!', go: 'Fight!', victory: 'Victory!', defeat: 'Defeat', draw: 'Draw', crowns: 'Crowns', rematch: 'Rematch', home: 'Home', rewards: 'Rewards', xp: 'XP', chest_won: 'New chest', chest_full: 'No free chest slot',
  daily_offers: "Today's Offers", buy: 'Buy', bought: 'Bought', coin_pack: 'Coin Pack', chest_shop: 'Chests', top_players: 'Top Players', offline_rank: 'Global board unavailable; see your league', your_rank: 'Your rank', league: 'League',
  played: 'Battles', won: 'Wins', towers: 'Towers', best: 'Best trophies', win_rate: 'Win rate', no_hist: 'No battles yet', exit: 'Exit', pause: 'Pause', resume: 'Resume', leave: 'Surrender', leave_q: 'Leave the battle? It counts as a loss.',
  elixir: 'Elixir', cost: 'Cost', hp: 'HP', dmg: 'Damage', speed: 'Speed', range: 'Range', target: 'Targets', rarity: 'Rarity', count: 'Count', life: 'Lifetime', up_to: 'Upgrade to level', t_g: 'Ground', t_a: 'Ground & air', t_b: 'Buildings', t_s: 'Area', tip_deploy: 'Drag a card onto your half of the field', tip_spell: 'Spells can be cast anywhere', next: 'Next', new_card: 'New card!', level_up: 'Level up!', lv_reward: 'Level reward', ok: 'OK', back: 'Back', close: 'Close', tutorial: 'Drag a card onto your half, manage your elixir and break the enemy King Tower!', overtime: 'Time up', bot: 'Bot', tower_k: 'King',
};
export const DICT = { fa: FA, en: EN };
