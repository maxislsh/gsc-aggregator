// Made-up Google results and web pages for the SERP page in demo mode. The answers have the shape of
// Bright Data's JSON and real HTML, so demo data goes through the same code as live data.
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const sleep = ms => new Promise(r => setTimeout(r, ms));

const HOSTS = ['guide-hub', 'expert-advice', 'topchoice', 'prostore', 'cityservice', 'daily-review', 'bestrated', 'infocenter', 'quickhelp', 'compare-it', 'masterclub', 'familytips', 'openanswers', 'smartpick', 'localpros', 'wikihow-to', 'pricewatch', 'forum-talk', 'newsroom', 'studio-one', 'homebase', 'trustlist', 'factbook', 'askdesk', 'primeline', 'checkpoint', 'goodstart', 'fieldnotes', 'clearview', 'toolbox'];
const L = {
  en: { title: ['{q}: full guide for 2026', '{q}: prices and options', 'How to choose {q}', '{q} explained by experts', '{q} | Book online'], desc: 'All about {q}: how much it costs, how it works, who it suits and what to check before you pay.',
    s: [['What is {q}', 'In short, {q} is a service that people compare by price, quality and warranty. A good specialist explains every step before the work starts.'], ['How much does it cost', 'The average price depends on the materials, the city and the experience of the specialist. Ask for a written estimate and check what the price includes.'],
      ['How it works step by step', 'First comes a free consultation, then a treatment plan, then the work itself. Most people need two or three visits and a follow-up check.'], ['Pros and cons', 'The main advantages are a long service life and a natural look. The drawbacks are the price and the recovery time.'],
      ['How to choose a specialist', 'Look at the certificates, before and after photos and real reviews. Ask about the warranty and the payment plan.'], ['Reviews from customers', 'Customers mention the friendly staff, the clear estimate and the result that lasts. Some complain about the waiting time.'],
      ['Aftercare tips', 'Follow the written instructions, keep the follow-up check and avoid heavy load in the first week. Recovery time differs from person to person.'], ['Alternatives', 'If the price is too high, look at the cheaper options. Compare the service life and the warranty before you decide.']],
    qa: ['How long does {q} last?', 'Is {q} painful?', 'Is there a payment plan?', 'What affects the price of {q}?'], rel: ['{q} near me', '{q} reviews', '{q} before and after', 'cheap {q}', '{q} with insurance', '{q} 2026'], faq: 'Frequently asked questions', row: ['Option', 'Price', 'Warranty'] },
  ru: { title: ['{q}: подробный гид 2026', '{q}: цены и варианты', 'Как выбрать: {q}', '{q}: советы экспертов', '{q} | Запись онлайн'], desc: 'Всё про {q}: сколько стоит, как проходит, кому подходит и что проверить перед оплатой.',
    s: [['Что это такое', 'Если коротко, {q} сравнивают по цене, качеству и гарантии. Хороший специалист объясняет каждый этап до начала работы.'], ['Сколько стоит', 'Средняя цена зависит от материалов, города и опыта специалиста. Попросите письменную смету и проверьте, что входит в стоимость.'],
      ['Как проходит: этапы', 'Сначала бесплатная консультация, затем план лечения, затем сама работа. Обычно нужны два или три визита и контрольный осмотр.'], ['Плюсы и минусы', 'Главные преимущества: долгий срок службы и естественный вид. Недостатки: цена и время восстановления.'],
      ['Как выбрать специалиста', 'Посмотрите сертификаты, фото до и после и настоящие отзывы. Спросите про гарантию и оплату в рассрочку.'], ['Отзывы клиентов', 'Клиенты отмечают вежливый персонал, понятную смету и стойкий результат. Некоторые жалуются на время ожидания.'],
      ['Уход после процедуры', 'Следуйте письменным инструкциям, не пропускайте контрольный осмотр и избегайте нагрузки в первую неделю. Время восстановления у всех разное.'], ['Альтернативы', 'Если цена слишком высокая, посмотрите варианты дешевле. Сравните срок службы и гарантию до решения.']],
    qa: ['Как долго держится результат?', 'Это больно?', 'Есть ли оплата в рассрочку?', 'От чего зависит цена?'], rel: ['{q} рядом', '{q} отзывы', '{q} до и после', 'недорого {q}', '{q} в рассрочку', '{q} 2026'], faq: 'Частые вопросы', row: ['Вариант', 'Цена', 'Гарантия'] },
  uk: { title: ['{q}: докладний гід 2026', '{q}: ціни та варіанти', 'Як обрати: {q}', '{q}: поради експертів', '{q} | Запис онлайн'], desc: 'Усе про {q}: скільки коштує, як проходить, кому підходить і що перевірити перед оплатою.',
    s: [['Що це таке', 'Якщо коротко, {q} порівнюють за ціною, якістю та гарантією. Добрий спеціаліст пояснює кожен етап до початку роботи.'], ['Скільки коштує', 'Середня ціна залежить від матеріалів, міста та досвіду спеціаліста. Попросіть письмовий кошторис і перевірте, що входить у вартість.'],
      ['Як проходить: етапи', 'Спочатку безкоштовна консультація, потім план лікування, потім сама робота. Зазвичай потрібні два або три візити та контрольний огляд.'], ['Плюси та мінуси', 'Головні переваги: довгий термін служби та природний вигляд. Недоліки: ціна та час відновлення.'],
      ['Як обрати спеціаліста', 'Подивіться сертифікати, фото до і після та справжні відгуки. Запитайте про гарантію та оплату частинами.'], ['Відгуки клієнтів', 'Клієнти відзначають привітний персонал, зрозумілий кошторис і стійкий результат. Дехто скаржиться на час очікування.'],
      ['Догляд після процедури', 'Дотримуйтеся письмових інструкцій, не пропускайте контрольний огляд і уникайте навантаження в перший тиждень. Час відновлення у всіх різний.'], ['Альтернативи', 'Якщо ціна зависока, подивіться дешевші варіанти. Порівняйте термін служби та гарантію до рішення.']],
    qa: ['Як довго тримається результат?', 'Чи це боляче?', 'Чи є оплата частинами?', 'Від чого залежить ціна?'], rel: ['{q} поруч', '{q} відгуки', '{q} до і після', 'недорого {q}', '{q} частинами', '{q} 2026'], faq: 'Поширені запитання', row: ['Варіант', 'Ціна', 'Гарантія'] },
};
const langOf = q => /[іїєґ]/i.test(q) ? 'uk' : /[а-яё]/i.test(q) ? 'ru' : 'en';
const h = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cap = s => s[0].toUpperCase() + s.slice(1);
const put = (s, q) => cap(s.replaceAll('{q}', q));

export function demoSerp() {
  // Which page a made-up address stands for: { q, k, own }.
  const pages = new Map();
  return {
    async search({ q, gl, device }, start, site) {
      await sleep(500 + Math.random() * 500);
      const t = L[langOf(q)], r = rng(hash(q + gl + device)), order = [...HOSTS].sort(() => r() - 0.5), ownAt = 5 + Math.floor(r() * 4), slug = encodeURIComponent(q.replace(/\s+/g, '-'));
      const organic = Array.from({ length: 10 }, (_, j) => {
        const k = start + j, own = site && k === ownAt, host = own ? site.replace(/^sc-domain:/, 'https://').replace(/\/$/, '') : `https://${order[k % 30]}-demo.${gl === 'us' ? 'com' : gl}`, link = `${host}/${slug}/`;
        pages.set(link, { q, k, own });
        return { link, title: put(t.title[own ? 4 : k % 5], q), description: put(t.desc, q), rank: j + 1, global_rank: j + 3 };
      });
      if (start) return { organic };
      return { general: { query: q }, organic,
        people_also_ask: t.qa.map((x, i) => ({ question: put(x, q), answer: put(t.s[i][1], q), link: organic[i].link })),
        related: t.rel.map(x => ({ text: x.replaceAll('{q}', q) })),
        ai_overview: r() < 0.7 ? { texts: [{ type: 'paragraph', snippet: put(t.s[0][1], q) }, { type: 'paragraph', snippet: put(t.s[1][1], q) }], references: organic.slice(1, 4).map(o => ({ href: o.link, title: o.title })) } : undefined,
        top_ads: r() < 0.6 ? [{ link: 'https://ads-demo.com/', title: put(t.title[1], q) }] : [],
        snack_pack: r() < 0.5 ? ['Alpha', 'Beta', 'Gamma'].map(n => ({ name: `${n} Demo`, rating: +(4 + r()).toFixed(1), reviews_cnt: Math.round(r() * 400) })) : [],
        videos: r() < 0.4 ? [{ link: 'https://www.youtube.com/watch?v=demo', title: put(t.title[2], q) }] : [] };
    },
    async page(url) {
      await sleep(200 + Math.random() * 900);
      const p = pages.get(url) || { q: decodeURIComponent(url.split('/').filter(Boolean).pop() || 'demo').replace(/-/g, ' '), k: 9, own: true };
      const { q, k, own } = p, r = rng(hash(url)), t = L[langOf(q)];
      if (!own && r() < 0.08) throw new Error('HTTP 403');
      const js = !own && r() < 0.05, title = put(t.title[own ? 4 : k % 5], q), faq = !own && r() < 0.65;
      // The user's own page is made thinner than the others, so the comparison has something to say.
      const secs = t.s.filter((_, i) => own ? i === 0 || i === 4 : r() < 0.72), reps = own ? 2 : 3 + Math.floor(r() * 5);
      const ld = [{ '@type': 'Article', headline: title, datePublished: `2026-0${1 + Math.floor(r() * 9)}-12`, author: { '@type': 'Person', name: 'Demo Author' } }, { '@type': 'BreadcrumbList' }];
      if (faq) ld.push({ '@type': 'FAQPage', mainEntity: t.qa.map(x => ({ '@type': 'Question', name: put(x, q) })) });
      const html = `<!doctype html><html lang="${langOf(q)}"><head><title>${h(title)}</title><meta name="viewport" content="width=device-width">
        ${own ? '' : `<meta name="description" content="${h(put(t.desc, q))}"><meta property="og:title" content="${h(title)}"><meta property="og:image" content="/cover.jpg">`}
        <link rel="canonical" href="${h(url)}">${r() < 0.3 ? '<link rel="alternate" hreflang="en" href="/en/"><link rel="alternate" hreflang="uk" href="/uk/">' : ''}
        ${own ? '' : `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': ld })}</script>`}</head><body>
        <header><nav><a href="/">Home</a><a href="/about">About</a></nav></header><main>${js ? '<div id="app"></div>' : `<h1>${h(put('{q}', q))}</h1><p>${h(put(t.desc, q))}</p>
        ${!own && r() < 0.5 ? `<ul>${secs.map((_, i) => `<li><a href="#s${i}">${i + 1}</a></li>`).join('')}</ul>` : ''}
        ${secs.map(([a, b], i) => `<h2 id="s${i}">${h(put(a, q))}</h2>${`<p>${h(put(b, q))}</p>`.repeat(reps)}${r() < 0.5 ? `<img src="${i}.jpg"${r() < 0.6 ? ` alt="${h(q)}"` : ''}>` : ''}${r() < 0.35 ? `<ul>${t.rel.slice(0, 4).map(x => `<li>${h(put(x, q))}</li>`).join('')}</ul>` : ''}`).join('')}
        ${!own && r() < 0.6 ? `<table><tr>${t.row.map(x => `<th>${h(x)}</th>`).join('')}</tr><tr><td>A</td><td>100</td><td>1</td></tr><tr><td>B</td><td>200</td><td>5</td></tr></table>` : ''}
        ${faq ? `<h2>${h(t.faq)}</h2>${t.qa.map((x, i) => `<h3>${h(put(x, q))}</h3><p>${h(put(t.s[i][1], q))}</p>`).join('')}` : ''}<p><a href="/contacts">→</a> <a href="tel:+100000000">+1 000</a></p>`}</main><footer><p>Demo</p></footer></body></html>`;
      return { url, status: 200, html, bytes: html.length, ms: Math.round(200 + r() * 900), robots: '', cut: false };
    },
  };
}
