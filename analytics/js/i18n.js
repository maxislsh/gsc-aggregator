// Interface languages. English is the source text in the code; this file maps it to
// Russian and Ukrainian. A MutationObserver translates the page as it renders, so
// views stay written in English. t() is for text built from parts in code.
import { setLocale } from './util.js?v=202612211347';

export const LANGS = [['en', 'EN'], ['uk', 'UA'], ['ru', 'RU']];
let lang = 'en';
export const getLang = () => lang;

const D = {
  ru: {
    "Dashboard": "Дашборд",
    "Properties": "Ресурсы",
    "Property": "Ресурс",
    "Date range": "Период",
    "Comparison": "Сравнение",
    "Channel": "Канал",
    "Device": "Устройство",
    "Refresh data": "Обновить данные",
    "Language": "Язык",
    "Demo data": "Демо-данные",
    "Google Analytics": "Google Analytics",
    "Loading…": "Загрузка…",
    "Daily chart": "График по дням",
    "Last 7 days": "Последние 7 дней",
    "Last 28 days": "Последние 28 дней",
    "Last 90 days": "Последние 90 дней",
    "Last 6 months": "Последние 6 месяцев",
    "Last 12 months": "Последние 12 месяцев",
    "Custom dates": "Свои даты",
    "vs previous period": "к прошлому периоду",
    "vs last year": "к прошлому году",
    "No comparison": "Без сравнения",
    "All channels": "Все каналы",
    "All devices": "Все устройства",
    "Mobile": "Мобильные",
    "Desktop": "Компьютеры",
    "Tablet": "Планшеты",
    "Sessions": "Сеансы",
    "Users": "Пользователи",
    "Key events": "Ключевые события",
    "Key event rate": "Конверсия",
    "Revenue": "Доход",
    "Engagement rate": "Вовлечённость",
    "Views": "Просмотры",
    "Event count": "Число событий",
    "Avg. engagement time": "Ср. время взаимодействия",
    "Change": "Изменение",
    "Share": "Доля",
    "Trend": "Тренд",
    "All properties": "Все ресурсы",
    "Daily performance": "Показатели по дням",
    "Biggest gains": "Самый большой рост",
    "Biggest drops": "Самое большое падение",
    "No property grew this period.": "За этот период ни один ресурс не вырос.",
    "No property dropped this period.": "За этот период ни один ресурс не упал.",
    "On the sites right now": "Сейчас на сайтах",
    "Users active in the last 30 minutes.": "Активные пользователи за последние 30 минут.",
    "Nobody online at the moment.": "Сейчас никого нет на сайтах.",
    "Key events by property": "Ключевые события по ресурсам",
    "No key events yet. Mark events as key events in GA4 Admin.": "Ключевых событий пока нет. Отметьте события как ключевые в настройках GA4.",
    "No data for this period.": "За этот период нет данных.",
    "No data": "Нет данных",
    "Sort": "Сортировка",
    "Sort: Sessions": "Сортировка: сеансы",
    "Sort: Users": "Сортировка: пользователи",
    "Sort: Key events": "Сортировка: ключевые события",
    "Sort: Key event rate": "Сортировка: конверсия",
    "Sort: Session change %": "Сортировка: изменение сеансов, %",
    "Sort: Name": "Сортировка: название",
    "Search properties or accounts": "Поиск по ресурсам и аккаунтам",
    "Search": "Поиск",
    "Cards": "Карточки",
    "Table": "Таблица",
    "Export CSV": "Экспорт CSV",
    "Excel": "Excel",
    "Pin to top": "Закрепить сверху",
    "Unpin": "Открепить",
    "No properties match.": "Нет подходящих ресурсов.",
    "Open in Google Analytics ↗": "Открыть в Google Analytics ↗",
    "Channels": "Каналы",
    "Source / medium": "Источник / канал",
    "Landing pages": "Страницы входа",
    "Landing page": "Страница входа",
    "Pages": "Страницы",
    "Page": "Страница",
    "Countries": "Страны",
    "Country": "Страна",
    "Devices": "Устройства",
    "Events": "События",
    "Event": "Событие",
    "Key event": "Ключевое событие",
    "Tip: pick Organic Search in the channel filter to see which pages bring leads and sales from Google.": "Совет: выберите в фильтре канал Organic Search, чтобы увидеть, какие страницы приносят заявки и продажи из Google.",
    "Nothing here for this period.": "За этот период ничего нет.",
    "This property is not in your account.": "Этого ресурса нет в вашем аккаунте.",
    "Connect Google Analytics": "Подключение Google Analytics",
    "Your Google account": "Ваш аккаунт Google",
    "OAuth client ID": "OAuth client ID",
    "Connect Google account": "Подключить аккаунт Google",
    "Reconnect": "Переподключить",
    "Disconnect and use demo": "Отключить и открыть демо",
    "You are looking at demo data with made-up properties.": "Сейчас показаны демо-данные с выдуманными ресурсами.",
    "Your Google session ended. Reconnect to sync.": "Сессия Google закончилась. Переподключитесь, чтобы обновить данные.",
    "Until Google verifies Pulsedeck, only accounts added as test users can sign in. Google shows a warning screen first: choose Continue.": "Пока Google не проверил Pulsedeck, войти могут только аккаунты из списка тестовых пользователей. Сначала Google покажет предупреждение: нажмите «Продолжить».",
    "One-time setup in Google Cloud": "Разовая настройка в Google Cloud",
    "Google session ended. Showing cached data.": "Сессия Google закончилась. Показаны сохранённые данные.",
    "Reconnect Google": "Переподключить Google",
    "Paste the OAuth client ID first": "Сначала вставьте OAuth client ID",
    "No GA4 properties in this Google account.": "В этом аккаунте Google нет ресурсов GA4.",
    "Theme: system": "Тема: как в системе",
    "Theme: light": "Тема: светлая",
    "Theme: dark": "Тема: тёмная",
    "From": "С",
    "To": "По",
    "Cancel": "Отмена",
    "Apply": "Применить",
    "Privacy policy": "Политика конфиденциальности",
    "SERPdeck: Search Console for many sites": "SERPdeck: Search Console для многих сайтов",
    "Google sign-in needed": "Нужно войти в Google",
    "Google session expired": "Сессия Google истекла",
    "Sign-in window was closed": "Окно входа закрыто",
    "Google sign-in failed": "Не удалось войти в Google",
    "Analytics access was not granted. Tick the box on the Google screen.": "Доступ к Analytics не выдан. Отметьте галочку на экране Google.",
  },
  uk: {
    "Dashboard": "Дашборд",
    "Properties": "Ресурси",
    "Property": "Ресурс",
    "Date range": "Період",
    "Comparison": "Порівняння",
    "Channel": "Канал",
    "Device": "Пристрій",
    "Refresh data": "Оновити дані",
    "Language": "Мова",
    "Demo data": "Демо-дані",
    "Google Analytics": "Google Analytics",
    "Loading…": "Завантаження…",
    "Daily chart": "Графік по днях",
    "Last 7 days": "Останні 7 днів",
    "Last 28 days": "Останні 28 днів",
    "Last 90 days": "Останні 90 днів",
    "Last 6 months": "Останні 6 місяців",
    "Last 12 months": "Останні 12 місяців",
    "Custom dates": "Свої дати",
    "vs previous period": "до попереднього періоду",
    "vs last year": "до минулого року",
    "No comparison": "Без порівняння",
    "All channels": "Усі канали",
    "All devices": "Усі пристрої",
    "Mobile": "Мобільні",
    "Desktop": "Комп’ютери",
    "Tablet": "Планшети",
    "Sessions": "Сеанси",
    "Users": "Користувачі",
    "Key events": "Ключові події",
    "Key event rate": "Конверсія",
    "Revenue": "Дохід",
    "Engagement rate": "Залученість",
    "Views": "Перегляди",
    "Event count": "Кількість подій",
    "Avg. engagement time": "Сер. час взаємодії",
    "Change": "Зміна",
    "Share": "Частка",
    "Trend": "Тренд",
    "All properties": "Усі ресурси",
    "Daily performance": "Показники по днях",
    "Biggest gains": "Найбільше зростання",
    "Biggest drops": "Найбільше падіння",
    "No property grew this period.": "За цей період жоден ресурс не виріс.",
    "No property dropped this period.": "За цей період жоден ресурс не впав.",
    "On the sites right now": "Зараз на сайтах",
    "Users active in the last 30 minutes.": "Активні користувачі за останні 30 хвилин.",
    "Nobody online at the moment.": "Зараз нікого немає на сайтах.",
    "Key events by property": "Ключові події за ресурсами",
    "No key events yet. Mark events as key events in GA4 Admin.": "Ключових подій поки немає. Позначте події як ключові в налаштуваннях GA4.",
    "No data for this period.": "За цей період немає даних.",
    "No data": "Немає даних",
    "Sort": "Сортування",
    "Sort: Sessions": "Сортування: сеанси",
    "Sort: Users": "Сортування: користувачі",
    "Sort: Key events": "Сортування: ключові події",
    "Sort: Key event rate": "Сортування: конверсія",
    "Sort: Session change %": "Сортування: зміна сеансів, %",
    "Sort: Name": "Сортування: назва",
    "Search properties or accounts": "Пошук за ресурсами й акаунтами",
    "Search": "Пошук",
    "Cards": "Картки",
    "Table": "Таблиця",
    "Export CSV": "Експорт CSV",
    "Excel": "Excel",
    "Pin to top": "Закріпити зверху",
    "Unpin": "Відкріпити",
    "No properties match.": "Немає відповідних ресурсів.",
    "Open in Google Analytics ↗": "Відкрити в Google Analytics ↗",
    "Channels": "Канали",
    "Source / medium": "Джерело / канал",
    "Landing pages": "Сторінки входу",
    "Landing page": "Сторінка входу",
    "Pages": "Сторінки",
    "Page": "Сторінка",
    "Countries": "Країни",
    "Country": "Країна",
    "Devices": "Пристрої",
    "Events": "Події",
    "Event": "Подія",
    "Key event": "Ключова подія",
    "Tip: pick Organic Search in the channel filter to see which pages bring leads and sales from Google.": "Порада: оберіть у фільтрі канал Organic Search, щоб побачити, які сторінки приносять заявки й продажі з Google.",
    "Nothing here for this period.": "За цей період нічого немає.",
    "This property is not in your account.": "Цього ресурсу немає у вашому акаунті.",
    "Connect Google Analytics": "Підключення Google Analytics",
    "Your Google account": "Ваш акаунт Google",
    "OAuth client ID": "OAuth client ID",
    "Connect Google account": "Підключити акаунт Google",
    "Reconnect": "Перепідключити",
    "Disconnect and use demo": "Відключити й відкрити демо",
    "You are looking at demo data with made-up properties.": "Зараз показано демо-дані з вигаданими ресурсами.",
    "Your Google session ended. Reconnect to sync.": "Сесія Google закінчилася. Перепідключіться, щоб оновити дані.",
    "Until Google verifies Pulsedeck, only accounts added as test users can sign in. Google shows a warning screen first: choose Continue.": "Поки Google не перевірив Pulsedeck, увійти можуть лише акаунти зі списку тестових користувачів. Спершу Google покаже попередження: натисніть «Продовжити».",
    "One-time setup in Google Cloud": "Разове налаштування в Google Cloud",
    "Google session ended. Showing cached data.": "Сесія Google закінчилася. Показано збережені дані.",
    "Reconnect Google": "Перепідключити Google",
    "Paste the OAuth client ID first": "Спершу вставте OAuth client ID",
    "No GA4 properties in this Google account.": "У цьому акаунті Google немає ресурсів GA4.",
    "Theme: system": "Тема: як у системі",
    "Theme: light": "Тема: світла",
    "Theme: dark": "Тема: темна",
    "From": "З",
    "To": "По",
    "Cancel": "Скасувати",
    "Apply": "Застосувати",
    "Privacy policy": "Політика конфіденційності",
    "SERPdeck: Search Console for many sites": "SERPdeck: Search Console для багатьох сайтів",
    "Google sign-in needed": "Потрібно увійти в Google",
    "Google session expired": "Сесія Google закінчилася",
    "Sign-in window was closed": "Вікно входу закрито",
    "Google sign-in failed": "Не вдалося увійти в Google",
    "Analytics access was not granted. Tick the box on the Google screen.": "Доступ до Analytics не надано. Позначте галочку на екрані Google.",
  },
};
const PATTERNS = [];

// Translate one string. Leading and trailing spaces are kept.
export function tr(s) {
  if (lang === 'en' || !s) return s;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s), core = m[2];
  if (!core || !/[A-Za-z]/.test(core)) return s;
  let out = D[lang][core];
  if (out == null) {
    for (const [re, fn] of PATTERNS) { const g = fn && re.exec(core); if (g) { out = fn(lang, ...g.slice(1)); break; } }
  }
  return out == null ? s : m[1] + out + m[3];
}
// t() for text assembled in code, such as "vs 12 Dec".
export const t = (en, ru, uk) => lang === 'ru' ? ru : lang === 'uk' ? uk : en;

const ATTRS = ['placeholder', 'title', 'aria-label'];
const SKIP = 'script,style,textarea,code,td.k,.u,.dom,a.nm,input,.nm,.acc,.pname';
function walk(root) {
  if (root.nodeType === 3) { fixText(root); return; }
  if (root.nodeType !== 1) return;
  if (root.closest?.('script,style,textarea')) return;
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = tw.nextNode())) fixText(n);
  const els = root.querySelectorAll ? [root, ...root.querySelectorAll('[placeholder],[title],[aria-label]')] : [];
  for (const e of els) for (const a of ATTRS) { const v = e.getAttribute?.(a); if (v) { const x = tr(v); if (x !== v) e.setAttribute(a, x); } }
}
function fixText(n) {
  const p = n.parentElement;
  if (!p || p.closest(SKIP)) return;
  const x = tr(n.data);
  if (x !== n.data) n.data = x;
}

let obs = null;
export function setLang(l) {
  lang = ['ru', 'uk'].includes(l) ? l : 'en';
  document.documentElement.lang = lang;
  setLocale(lang === 'ru' ? 'ru-RU' : lang === 'uk' ? 'uk-UA' : 'en-GB');
  if (lang === 'en') { obs?.disconnect(); obs = null; return; }
  walk(document.body);
  if (!obs) {
    obs = new MutationObserver(list => {
      for (const m of list) {
        if (m.type === 'characterData') fixText(m.target);
        else if (m.type === 'attributes') { const v = m.target.getAttribute(m.attributeName); if (v) { const x = tr(v); if (x !== v) m.target.setAttribute(m.attributeName, x); } }
        else m.addedNodes.forEach(walk);
      }
    });
    obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
}
