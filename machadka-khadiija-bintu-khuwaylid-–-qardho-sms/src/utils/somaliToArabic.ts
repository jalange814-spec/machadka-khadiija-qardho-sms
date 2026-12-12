/**
 * Magacyada Soomaaliga (far Laatiin) u beddel far Carabi.
 * Marka hore: qaamuus magacyada caanka ah; haddii aan la helin: qawaaniin xarfaha.
 * Waxaa la isticmaalaa marka ardaygu aanu lahayn "arabicName".
 */

const NAMES: Record<string, string> = {
  maxamed: 'محمد', mohamed: 'محمد', mohammed: 'محمد', maxmaed: 'محمد', maxaxmed: 'محمد', axmed: 'أحمد', ahmed: 'أحمد',
  cali: 'علي', cabdi: 'عبدي', abdi: 'عبدي', cumar: 'عمر', cusmaan: 'عثمان', cisman: 'عثمان', xasan: 'حسن',
  xusayn: 'حسين', xuseen: 'حسين', xuseyn: 'حسين', yuusuf: 'يوسف', yuusf: 'يوسف', yuuusf: 'يوسف', muuse: 'موسى',
  ibraahim: 'إبراهيم', ismaaciil: 'إسماعيل', ciise: 'عيسى', aadam: 'آدم', aadan: 'آدم', nuur: 'نور', nuux: 'نوح',
  saalax: 'صالح', xirse: 'حرس', xirsi: 'حرس', mursal: 'مرسل', barre: 'بري', bare: 'بري', maxamuud: 'محمود', maxmauud: 'محمود',
  shire: 'شري', timir: 'تمر', madar: 'مدر', cawel: 'عول', jimcaale: 'جمعالي', abshir: 'أبشر', qaasim: 'قاسم',
  warsame: 'ورسمي', faysal: 'فيصل', fasyal: 'فيصل', siciid: 'سعيد', sicid: 'سعيد', faarax: 'فارح', jaamac: 'جامع',
  daauud: 'داود', daaud: 'داود', daahir: 'طاهر', khaliif: 'خليف', khadar: 'خضر', mahad: 'مهد', macalin: 'معلم',
  badal: 'بدل', xabiib: 'حبيب', deeq: 'ديق', shucayb: 'شعيب', burhaan: 'برهان', bashiir: 'بشير', mire: 'مري',
  buule: 'بولي', mowliid: 'مولد', idiris: 'إدرس', yaasiin: 'ياسين', yasiin: 'ياسين', yasin: 'ياسين', yaasin: 'ياسين',
  isxaaq: 'إسحاق', isaaq: 'إسحاق', mustafe: 'مصطفى', jaabir: 'جابر', ducaale: 'دعالي', ducale: 'دعالي', abuukar: 'أبوبكر',
  colaad: 'علاد', guul: 'غول', salaad: 'صلاد', sekeriya: 'زكريا', xaamid: 'حامد', hiirad: 'هيراد', bile: 'بلي',
  muumin: 'مؤمن', muxiyadiin: 'محي الدين', maxyiddiin: 'محي الدين', ayuub: 'أيوب', mucaad: 'معاذ', muscab: 'مصعب',
  barkhad: 'برخد', faraax: 'فرح', muxayadiin: 'محي الدين', cilmi: 'علمي', cabdale: 'عبدالله', cartan: 'عرتن',
  faadumo: 'فاطمة', caasho: 'عائشة', casho: 'عائشة', maryan: 'مريم', maryam: 'مريم', xaliimo: 'حليمة', xalimo: 'حليمة',
  khadiija: 'خديجة', sahro: 'زهرة', saynab: 'زينب', zaynab: 'زينب', hodan: 'هدن', hodon: 'هدن', maaido: 'مائدة',
  faaiso: 'فائزة', faiso: 'فائزة', muno: 'منى', nasra: 'نصرة', nasro: 'نصرة', sundus: 'سندس', sacdiyo: 'سعدية',
  fowsiya: 'فوزية', muxubo: 'محبة', muxubbo: 'محبة', fartuun: 'فرتون', aamino: 'آمنة', aamina: 'آمنة', aamin: 'آمنة',
  saabiriin: 'صابرين', saytuun: 'زيتون', najax: 'نجاح', kowsar: 'كوثر', safa: 'صفا', mumtaas: 'ممتاز',
  jawaahir: 'جواهر', anisa: 'أنيسة', aniso: 'أنيسة', raado: 'روضة', roodo: 'روضة', rooodo: 'روضة', xamdi: 'حمدي',
  luul: 'لول', xubi: 'حبي', safiyo: 'صفية', sumayo: 'سمية', amiiro: 'أميرة', raaqiyo: 'رايقة', nafiso: 'نفيسة',
  farxiyo: 'فرحية', nimco: 'نعمة', ubax: 'أبح', canab: 'عنب', kaamil: 'كامل', aasiya: 'آسية', aasiyo: 'آسية',
  fahiimo: 'فهيمة', nastiixo: 'نصيحة', mastuur: 'مستور', khayro: 'خيرة', xaawo: 'حواء', fatxi: 'فتح', samsam: 'زمزم',
  rayaan: 'ريان', xaniifa: 'حنيفة', soweydo: 'سويدة', suwaydo: 'سويدة', liin: 'لين', fardowso: 'فردوسة',
  maymuun: 'ميمون', xafso: 'حفصة', khadro: 'خضرة', ifraax: 'إفراح', saamiyo: 'سامية', samiiro: 'سميرة',
  maariyo: 'مارية', hani: 'هاني', najma: 'نجمة', layla: 'ليلى', huda: 'هدى', ayaan: 'أيان', iimaan: 'إيمان',
  iqra: 'إقرأ', iqro: 'إقرأ', isro: 'إسراء', asmaa: 'أسماء', yaasmiin: 'ياسمين', ladan: 'لدن', lake: 'لكي',
  deeqo: 'ديقو', naciima: 'نعيمة', caaliyo: 'عالية', johro: 'جوهرة', falastiin: 'فلسطين', bahjo: 'بهجة',
  kaafi: 'كافي', fahmo: 'فهمة', bushra: 'بشرى', bishaaro: 'بشارة', xabiibo: 'حبيبة', mataan: 'متان',
  sabaax: 'صباح', abdiraxmaan: 'عبدالرحمن', cabdiraxmaan: 'عبدالرحمن', cabdishakuur: 'عبدالشكور',
  cabdalle: 'عبدالله', cabdul: 'عبدل', cabdinuur: 'عبدالنور',
};

/** "c/xxx" -> عبد + magaca dambe */
const ABD: Record<string, string> = {
  laahi: 'الله', raxmaan: 'الرحمن', raxman: 'الرحمن', qaadir: 'القادر', casiis: 'العزيز', risaaq: 'الرزاق',
  rashiid: 'الرشيد', rshiid: 'الرشيد', kariim: 'الكريم', salaan: 'السلام', salaam: 'السلام', xakiin: 'الحكيم',
  xakiim: 'الحكيم', shakuur: 'الشكور', fatax: 'الفتاح', fataax: 'الفتاح', wahaab: 'الوهاب', weli: 'الولي',
  wali: 'الولي', wale: 'الولي', xaafid: 'الحافظ', qani: 'الغني', waaxid: 'الواحد', samad: 'الصمد', nuur: 'النور',
  majiid: 'المجيد', naasir: 'الناصر', xamiid: 'الحميد', kaafi: 'الكافي', qaadar: 'القادر',
};

const DIGRAPHS: [string, string][] = [
  ['kh', 'خ'], ['sh', 'ش'], ['dh', 'ذ'], ['aa', 'ا'], ['ii', 'ي'], ['uu', 'و'], ['oo', 'و'], ['ee', 'ي'],
];
const LETTERS: Record<string, string> = {
  b: 'ب', t: 'ت', j: 'ج', x: 'ح', d: 'د', r: 'ر', s: 'س', c: 'ع', g: 'غ', f: 'ف', q: 'ق', k: 'ك', l: 'ل',
  m: 'م', n: 'ن', w: 'و', h: 'ه', y: 'ي', z: 'ز', p: 'ب', v: 'ف',
};

function wordByRules(w: string): string {
  let out = '';
  let i = 0;
  while (i < w.length) {
    const two = w.slice(i, i + 2);
    const dg = DIGRAPHS.find(([k]) => k === two);
    if (dg) {
      out += i === 0 && /^(aa|ii|uu|oo|ee)$/.test(two) ? (two === 'aa' ? 'آ' : 'إ') : dg[1];
      i += 2;
      continue;
    }
    const ch = w[i];
    if ('aeiou'.includes(ch)) {
      if (i === 0) out += ch === 'u' || ch === 'o' ? 'أ' : ch === 'i' || ch === 'e' ? 'إ' : 'أ';
      else if (i === w.length - 1) out += ch === 'o' || ch === 'a' ? 'ة' : ch === 'i' || ch === 'e' ? 'ي' : 'و';
      i += 1;
      continue;
    }
    if (ch === "'") {
      out += 'ئ';
      i += 1;
      continue;
    }
    out += LETTERS[ch] || '';
    i += 1;
  }
  return out;
}

function wordToArabic(raw: string): string {
  const w = raw.toLowerCase().replace(/[’`]/g, "'");
  const abd = /^c\/(.+)$/.exec(w) || /^(?:cabdi|abdi)(.+)$/.exec(w.replace(/'/g, ''));
  if (abd && ABD[abd[1]]) return `عبد${ABD[abd[1]]}`;
  if (/^c\//.test(w)) return `عبد${wordByRules(w.slice(2))}`;
  const key = w.replace(/'/g, '');
  if (NAMES[key]) return NAMES[key];
  return wordByRules(w);
}

export function somaliNameToArabic(name: string): string {
  if (!name) return '';
  if (/[؀-ۿ]/.test(name)) return name.trim();
  return name
    .replace(/\d+/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .map(wordToArabic)
    .join(' ')
    .trim();
}
