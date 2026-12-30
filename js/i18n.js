// Interface languages. English is the source text in the code; this file maps it to
// Russian and Ukrainian. A MutationObserver translates the page as it renders, so
// views stay written in English. t() is for text built from parts in code.
import { setLocale } from './util.js?v=202612301415';

export const LANGS = [['en', 'EN'], ['uk', 'UA'], ['ru', 'RU']];
let lang = 'en';
export const getLang = () => lang;

// Plural form index for ru/uk: 0 = 1 сайт, 1 = 2 сайта, 2 = 5 сайтов.
const pf = n => { n = Math.abs(n) % 100; const d = n % 10; return n > 10 && n < 20 ? 2 : d === 1 ? 0 : d >= 2 && d <= 4 ? 1 : 2; };
const pl = (l, n, forms) => forms[l][pf(+String(n).replace(/[^\d]/g, '') || 0)];
const W = {
  site: { ru: ['сайт', 'сайта', 'сайтов'], uk: ['сайт', 'сайти', 'сайтів'] },
  click: { ru: ['клик', 'клика', 'кликов'], uk: ['клік', 'кліки', 'кліків'] },
  day: { ru: ['день', 'дня', 'дней'], uk: ['день', 'дні', 'днів'] },
  row: { ru: ['строки', 'строк', 'строк'], uk: ['рядка', 'рядків', 'рядків'] },
};

const D = {
  ru: {
    'Dashboard': 'Дашборд', 'Sites': 'Сайты', 'Movers': 'Движения', 'Alerts': 'Алерты', 'Inspect URL': 'Проверка URL', 'Indexing': 'Индексация', 'Speed': 'Скорость', 'SERP': 'Выдача', 'Google results': 'Выдача Google', 'Report': 'Отчёт',
    'Find site': 'Найти сайт', 'Filters': 'Фильтры', 'Demo data': 'Демо-данные', 'Search Console': 'Search Console', 'Reconnect Google': 'Переподключить Google',
    'Connect your Search Console': 'Подключить Search Console', 'Google session ended. Showing cached data.': 'Сессия Google закончилась. Показаны сохранённые данные.',
    'Dismiss': 'Скрыть', 'All': 'Все', 'Untagged': 'Без тега',
    'Clicks': 'Клики', 'Impressions': 'Показы', 'CTR': 'CTR', 'Avg. position': 'Ср. позиция', 'Impr.': 'Показы', 'Pos.': 'Поз.', 'Position': 'Позиция',
    'Daily clicks and impressions': 'Клики и показы по дням', 'Daily performance': 'Эффективность по дням', 'Google updates': 'Апдейты Google',
    'Biggest gains': 'Самый большой рост', 'Biggest drops': 'Самое большое падение', 'Clicks by tag': 'Клики по тегам',
    'No site grew this period.': 'За этот период ни один сайт не вырос.', 'No site dropped this period.': 'За этот период ни один сайт не упал.',
    'Privacy policy': 'Политика конфиденциальности', 'Source on GitHub': 'Код на GitHub',
    'Date range and comparison': 'Период и сравнение', 'Date range': 'Период', 'Refresh data': 'Обновить данные', 'Daily chart': 'График по дням',
    'Jump to a site or page…': 'Перейти к сайту или разделу…', 'Connect and settings': 'Подключение и настройки',
    'Sort: Clicks': 'Сортировка: клики', 'Sort: Impressions': 'Сортировка: показы', 'Sort: CTR': 'Сортировка: CTR', 'Sort: Position': 'Сортировка: позиция',
    'Sort: Click change': 'Сортировка: изменение кликов', 'Sort: Click change %': 'Сортировка: изменение кликов, %', 'Sort: Name': 'Сортировка: название',
    'Cards': 'Карточки', 'Table': 'Таблица', 'Export CSV': 'Экспорт CSV', 'Edit': 'Изменить', '+ tag': '+ тег', 'Tags': 'Теги', 'Trend': 'Тренд', 'Site': 'Сайт',
    'Search domain or tag': 'Поиск по домену или тегу', 'Search sites': 'Поиск сайтов', 'Sort': 'Сортировка', 'Pin to top': 'Закрепить сверху', 'Unpin': 'Открепить',
    'No sites match these filters.': 'Нет сайтов под эти фильтры.', 'Loading…': 'Загрузка…',
    'Losers': 'Падение', 'Winners': 'Рост', 'Ignore sites under': 'Не учитывать сайты меньше', 'clicks': 'кликов', 'impressions': 'показов',
    'Before': 'Было', 'Now': 'Стало', 'Change': 'Изменение', 'Relative': 'Относительно', 'Nothing here for this period.': 'За этот период ничего нет.',
    'Movers compare two periods. Pick a comparison in the date menu.': 'Движения сравнивают два периода. Выберите сравнение в меню дат.', 'Choose comparison': 'Выбрать сравнение',
    'Rule': 'Правило', 'Metric': 'Метрика', 'Drop of at least, %': 'Падение не меньше, %', 'Window': 'Окно',
    'Checked every time data syncs. Sites that match are outlined in red on the Sites page.': 'Проверяется при каждой синхронизации. Сайты, которые попали под правило, обведены красным на странице «Сайты».',
    'All quiet. Loosen the rule to see smaller moves.': 'Всё спокойно. Ослабьте правило, чтобы увидеть небольшие изменения.',
    'Inspect URLs': 'Проверка URL', 'Paste up to 100 URLs, one per line. Google allows 2,000 inspections a day per property.': 'Вставьте до 100 URL, по одному в строке. Google разрешает 2 000 проверок в день на ресурс.',
    'Property: detect from URL': 'Ресурс: определить по URL', 'Inspect': 'Проверить', 'Inspecting…': 'Проверяю…', 'URLs to inspect': 'URL для проверки', 'Property': 'Ресурс',
    'Copy results as CSV': 'Копировать результаты в CSV', 'Indexed': 'В индексе', 'Not indexed': 'Не в индексе', 'Error': 'Ошибка', 'Partial': 'Частично', 'Checking…': 'Проверяю…',
    'Coverage': 'Покрытие', 'Indexing allowed': 'Индексация разрешена', 'Page fetch': 'Загрузка страницы', 'Last crawl': 'Последнее сканирование', 'Crawled as': 'Сканировал',
    'User canonical': 'Канонический (ваш)', 'Google canonical': 'Канонический (Google)', 'Sitemaps': 'Sitemaps', 'Referring URLs': 'Ссылающиеся URL', 'Mobile usability': 'Мобильная версия',
    'Rich results': 'Расширенные результаты', 'Open full report in Search Console ↗': 'Открыть полный отчёт в Search Console ↗', 'Canonical differs': 'Канонический отличается',
    'No matching property in this account': 'В аккаунте нет подходящего ресурса', 'Google sign-in needed': 'Нужно войти в Google', 'Google session expired': 'Сессия Google истекла',
    'Submitted and indexed': 'Отправлена и проиндексирована', 'Crawled - currently not indexed': 'Просканирована, но пока не проиндексирована', 'Not found (404)': 'Не найдена (404)',
    'Checking sitemaps…': 'Проверяю sitemaps…', 'All sitemaps look healthy': 'Все sitemaps в порядке', 'Refresh': 'Обновить', 'Status': 'Статус', 'Submitted URLs': 'Отправлено URL',
    'Errors': 'Ошибки', 'Warnings': 'Предупреждения', 'Last read by Google': 'Google читал', 'Filter sites': 'Фильтр сайтов', 'OK': 'OK', 'Not read 14+ days': 'Не читался 14+ дней',
    'No sitemap': 'Нет sitemap', 'Failed to load': 'Не загрузилось', 'pending': 'в очереди', 'index': 'индекс',
    "Sitemaps submitted in Search Console. Google's API does not report page indexing counts; use Inspect URL for single pages.": 'Sitemaps, отправленные в Search Console. API Google не отдаёт число проиндексированных страниц, отдельные страницы проверяйте в «Проверке URL».',
    'Connect Search Console': 'Подключение Search Console', 'Your Google account': 'Ваш аккаунт Google', 'OAuth client ID': 'OAuth client ID',
    'Connect Google account': 'Подключить аккаунт Google', 'Reconnect': 'Переподключить', 'Disconnect and use demo': 'Отключить и открыть демо', 'Reload demo data': 'Перезагрузить демо-данные',
    'You are looking at demo data with made-up sites.': 'Сейчас показаны демо-данные с выдуманными сайтами.', 'Your Google session ended. Reconnect to sync.': 'Сессия Google закончилась. Переподключитесь, чтобы обновить данные.',
    'Read-only access (': 'Доступ только на чтение (', '). Data goes straight from Google to this browser and is cached here in IndexedDB. Nothing is sent anywhere else.': '). Данные идут напрямую из Google в этот браузер и кэшируются здесь в IndexedDB. Больше никуда ничего не отправляется.',
    'One-time setup in Google Cloud': 'Разовая настройка в Google Cloud', 'Open': 'Откройте', 'and enable it for a project.': 'и включите его для проекта.',
    'Set up the': 'Настройте', ': External, add yourself and teammates as test users.': ': External, добавьте себя и коллег как тестовых пользователей.',
    'Create': 'Создайте', '→ OAuth client ID → Web application.': '→ OAuth client ID → Web application.', 'Under Authorized JavaScript origins add': 'В Authorized JavaScript origins добавьте',
    '(and': '(и', 'for local work).': 'для локальной работы).', 'Paste the client ID here and connect.': 'Вставьте сюда client ID и подключитесь.',
    'Cache': 'Кэш', 'Clear cached data': 'Очистить кэш', 'Connect your Google account to load your Search Console properties.': 'Подключите аккаунт Google, чтобы загрузить ресурсы Search Console.',
    'No Search Console properties found for this account.': 'В этом аккаунте нет ресурсов Search Console.', 'Settings': 'Настройки',
    '← All sites': '← Все сайты', 'Edit tags': 'Изменить теги', 'Open in Search Console ↗': 'Открыть в Search Console ↗',
    'Queries': 'Запросы', 'Pages': 'Страницы', 'Countries': 'Страны', 'Devices': 'Устройства', 'Copy CSV': 'Копировать CSV', 'Download CSV': 'Скачать CSV',
    'Query': 'Запрос', 'Page': 'Страница', 'Country': 'Страна', 'Device': 'Устройство', 'Δ clicks': 'Δ кликов', 'Δ pos.': 'Δ поз.', 'Filter rows': 'Фильтр строк',
    'Nothing matches.': 'Ничего не найдено.', 'new': 'новый', 'lost': 'пропал', 'Mobile': 'Мобильные', 'Desktop': 'Компьютеры', 'Tablet': 'Планшеты',
    'Last day': 'Последний день', 'Last 3 days': 'Последние 3 дня', 'Last 7 days': 'Последние 7 дней', 'Last 14 days': 'Последние 14 дней', 'Last 28 days': 'Последние 28 дней',
    'Last 3 months': 'Последние 3 месяца', 'Last 6 months': 'Последние 6 месяцев', 'Last 12 months': 'Последние 12 месяцев', 'Last 16 months': 'Последние 16 месяцев',
    'Custom': 'Свой период', 'Compare to': 'Сравнить с', 'Previous period': 'Предыдущий период', 'Same period last year': 'Тот же период год назад', 'Custom range': 'Свой диапазон',
    'No comparison': 'Без сравнения', 'Cancel': 'Отмена', 'Apply': 'Применить', 'vs previous': 'к прошлому', 'vs last year': 'к прошлому году',
    'Search type': 'Тип поиска', 'Web': 'Веб', 'Image': 'Картинки', 'Video': 'Видео', 'News tab': 'Вкладка «Новости»', 'Discover': 'Discover', 'Google News': 'Google Новости',
    'All countries': 'Все страны', 'All devices': 'Все устройства', 'Page URL contains': 'URL страницы содержит', 'Clear all': 'Сбросить всё',
    'Filters apply to every site, chart and table. Each filter set is cached separately.': 'Фильтры действуют на все сайты, графики и таблицы. Каждый набор фильтров кэшируется отдельно.',
    'Add': 'Добавить', 'Existing tags': 'Существующие теги', 'Done': 'Готово', 'Remove tag': 'Удалить тег', 'New tag, e.g. Clinics': 'Новый тег, например «Клиники»',
    'No tags yet': 'Тегов пока нет', 'System theme (click to switch)': 'Тема как в системе (нажмите, чтобы сменить)', 'Light theme (click to switch)': 'Светлая тема (нажмите, чтобы сменить)',
    'Dark theme (click to switch)': 'Тёмная тема (нажмите, чтобы сменить)', 'Language': 'Язык',
    'Cache cleared': 'Кэш очищен', 'Copy was blocked by the browser': 'Браузер заблокировал копирование', 'Download blocked here, use Copy CSV': 'Скачивание заблокировано, используйте «Копировать CSV»',
    'Paste an OAuth client ID ending in .apps.googleusercontent.com': 'Вставьте OAuth client ID, который заканчивается на .apps.googleusercontent.com',
    'Paste one or more full URLs starting with https://': 'Вставьте один или несколько полных URL, начиная с https://', 'Results copied': 'Результаты скопированы', 'CSV copied': 'CSV скопирован',
    'Domain property': 'Ресурс-домен', 'URL-prefix property': 'Ресурс с префиксом URL', 'Sign-in window was closed': 'Окно входа было закрыто',
    'Ukraine': 'Украина', 'United States': 'США', 'United Kingdom': 'Великобритания', 'Germany': 'Германия', 'Poland': 'Польша', 'France': 'Франция', 'Italy': 'Италия', 'Spain': 'Испания',
    'Netherlands': 'Нидерланды', 'Canada': 'Канада', 'Australia': 'Австралия', 'India': 'Индия', 'Turkey': 'Турция', 'Kazakhstan': 'Казахстан', 'Moldova': 'Молдова', 'Romania': 'Румыния',
    'Czechia': 'Чехия', 'Austria': 'Австрия', 'Switzerland': 'Швейцария', 'Belgium': 'Бельгия', 'Sweden': 'Швеция', 'Norway': 'Норвегия', 'Finland': 'Финляндия', 'Denmark': 'Дания',
    'Portugal': 'Португалия', 'Ireland': 'Ирландия', 'Israel': 'Израиль', 'UAE': 'ОАЭ', 'Brazil': 'Бразилия', 'Mexico': 'Мексика', 'Japan': 'Япония', 'Georgia': 'Грузия',
    'Lithuania': 'Литва', 'Latvia': 'Латвия', 'Estonia': 'Эстония',
    "Almost top 3": "Почти в топ-3",
    "Low CTR": "Низкий CTR",
    "Cannibalization": "Каннибализация",
    "Decaying pages": "Угасающие страницы",
    "Queries at positions 4–20 with enough impressions. “Extra clicks” is roughly what reaching position 3 would add.": "Запросы на позициях 4–20 с заметным числом показов. «Доп. клики» — примерно столько добавит выход на 3-ю позицию.",
    "Queries in the top 10 whose CTR is under half of what is typical for their position. Often a title or snippet problem.": "Запросы в топ-10, у которых CTR меньше половины обычного для их позиции. Часто дело в title или сниппете.",
    "Queries where two or more pages of this site each get at least 10% of the impressions.": "Запросы, по которым две и больше страниц сайта получают каждая не меньше 10% показов.",
    "Pages whose clicks fell week after week for the last 4 weeks of data, by at least 30%.": "Страницы, у которых клики падали неделя за неделей последние 4 недели, в сумме минимум на 30%.",
    "Extra clicks": "Доп. клики",
    "Typical CTR": "Обычный CTR",
    "Missed clicks": "Упущено кликов",
    "4 weeks": "4 недели",
    "First week": "Первая неделя",
    "Last week": "Последняя неделя",
    "Nothing found for this period. That is good news.": "За этот период ничего не найдено. И это хорошо.",
    "Brand vs non-brand": "Бренд и не бренд",
    "Add brand words, separated by commas, to split clicks.": "Впишите брендовые слова через запятую, чтобы разделить клики.",
    "Brand": "Бренд",
    "Non-brand": "Не бренд",
    "From the query table. Google hides rare queries, so totals are lower than in the chart.": "По таблице запросов. Google скрывает редкие запросы, поэтому суммы меньше, чем на графике.",
    "brand, brand name or /regex/": "бренд, название или /регулярка/",
    "Brand words": "Брендовые слова",
    "Notes": "Заметки",
    "Notes appear as markers on the charts, so you can match changes with your own work.": "Заметки видны отметками на графиках, чтобы сопоставлять изменения со своей работой.",
    "What changed, e.g. new titles on category pages": "Что изменили, например новые title на категориях",
    "Note": "Заметка",
    "Applies to": "Относится к",
    "This site": "Этот сайт",
    "All sites": "Все сайты",
    "No notes yet.": "Заметок пока нет.",
    "all sites": "все сайты",
    "Delete note": "Удалить заметку",
    "+ Note": "+ Заметка",
    "Date": "Дата",
    "Backup settings": "Резервная копия настроек",
    "Tags, pins, notes, brand words, alert rules, filters and preferences in one file. Your Google sign-in is not included.": "Теги, закрепы, заметки, брендовые слова, правила алертов, фильтры и настройки в одном файле. Вход в Google туда не попадает.",
    "Export settings": "Экспорт настроек",
    "Import settings": "Импорт настроек",
    "Settings imported": "Настройки импортированы",
    "This is not a SERPdeck settings file": "Это не файл настроек SERPdeck",
    "Settings copied": "Настройки скопированы",
    'Clinics': 'Клиники', 'E-commerce': 'E-commerce', 'Education': 'Образование', 'Hotels': 'Отели', 'Local services': 'Локальные услуги', 'Media': 'Медиа', 'Tile installers': 'Укладка плитки', 'Travel': 'Путешествия',
    "Open in Pulsedeck": "Открыть в Pulsedeck",
  },
  uk: {
    'Dashboard': 'Дашборд', 'Sites': 'Сайти', 'Movers': 'Зміни', 'Alerts': 'Алерти', 'Inspect URL': 'Перевірка URL', 'Indexing': 'Індексація', 'Speed': 'Швидкість', 'SERP': 'Видача', 'Google results': 'Видача Google', 'Report': 'Звіт',
    'Find site': 'Знайти сайт', 'Filters': 'Фільтри', 'Demo data': 'Демо-дані', 'Search Console': 'Search Console', 'Reconnect Google': 'Перепідключити Google',
    'Connect your Search Console': 'Підключити Search Console', 'Google session ended. Showing cached data.': 'Сесія Google закінчилася. Показано збережені дані.',
    'Dismiss': 'Сховати', 'All': 'Усі', 'Untagged': 'Без тегу',
    'Clicks': 'Кліки', 'Impressions': 'Покази', 'CTR': 'CTR', 'Avg. position': 'Сер. позиція', 'Impr.': 'Покази', 'Pos.': 'Поз.', 'Position': 'Позиція',
    'Daily clicks and impressions': 'Кліки й покази по днях', 'Daily performance': 'Ефективність по днях', 'Google updates': 'Апдейти Google',
    'Biggest gains': 'Найбільше зростання', 'Biggest drops': 'Найбільше падіння', 'Clicks by tag': 'Кліки за тегами',
    'No site grew this period.': 'За цей період жоден сайт не виріс.', 'No site dropped this period.': 'За цей період жоден сайт не впав.',
    'Privacy policy': 'Політика конфіденційності', 'Source on GitHub': 'Код на GitHub',
    'Date range and comparison': 'Період і порівняння', 'Date range': 'Період', 'Refresh data': 'Оновити дані', 'Daily chart': 'Графік по днях',
    'Jump to a site or page…': 'Перейти до сайту або розділу…', 'Connect and settings': 'Підключення й налаштування',
    'Sort: Clicks': 'Сортування: кліки', 'Sort: Impressions': 'Сортування: покази', 'Sort: CTR': 'Сортування: CTR', 'Sort: Position': 'Сортування: позиція',
    'Sort: Click change': 'Сортування: зміна кліків', 'Sort: Click change %': 'Сортування: зміна кліків, %', 'Sort: Name': 'Сортування: назва',
    'Cards': 'Картки', 'Table': 'Таблиця', 'Export CSV': 'Експорт CSV', 'Edit': 'Змінити', '+ tag': '+ тег', 'Tags': 'Теги', 'Trend': 'Тренд', 'Site': 'Сайт',
    'Search domain or tag': 'Пошук за доменом або тегом', 'Search sites': 'Пошук сайтів', 'Sort': 'Сортування', 'Pin to top': 'Закріпити вгорі', 'Unpin': 'Відкріпити',
    'No sites match these filters.': 'Немає сайтів під ці фільтри.', 'Loading…': 'Завантаження…',
    'Losers': 'Падіння', 'Winners': 'Зростання', 'Ignore sites under': 'Не враховувати сайти менше', 'clicks': 'кліків', 'impressions': 'показів',
    'Before': 'Було', 'Now': 'Стало', 'Change': 'Зміна', 'Relative': 'Відносно', 'Nothing here for this period.': 'За цей період нічого немає.',
    'Movers compare two periods. Pick a comparison in the date menu.': 'Зміни порівнюють два періоди. Оберіть порівняння в меню дат.', 'Choose comparison': 'Обрати порівняння',
    'Rule': 'Правило', 'Metric': 'Метрика', 'Drop of at least, %': 'Падіння не менше, %', 'Window': 'Вікно',
    'Checked every time data syncs. Sites that match are outlined in red on the Sites page.': 'Перевіряється при кожній синхронізації. Сайти, що потрапили під правило, обведені червоним на сторінці «Сайти».',
    'All quiet. Loosen the rule to see smaller moves.': 'Усе спокійно. Послабте правило, щоб побачити менші зміни.',
    'Inspect URLs': 'Перевірка URL', 'Paste up to 100 URLs, one per line. Google allows 2,000 inspections a day per property.': 'Вставте до 100 URL, по одному в рядку. Google дозволяє 2 000 перевірок на день для ресурсу.',
    'Property: detect from URL': 'Ресурс: визначити за URL', 'Inspect': 'Перевірити', 'Inspecting…': 'Перевіряю…', 'URLs to inspect': 'URL для перевірки', 'Property': 'Ресурс',
    'Copy results as CSV': 'Копіювати результати в CSV', 'Indexed': 'В індексі', 'Not indexed': 'Не в індексі', 'Error': 'Помилка', 'Partial': 'Частково', 'Checking…': 'Перевіряю…',
    'Coverage': 'Покриття', 'Indexing allowed': 'Індексацію дозволено', 'Page fetch': 'Завантаження сторінки', 'Last crawl': 'Останнє сканування', 'Crawled as': 'Сканував',
    'User canonical': 'Канонічний (ваш)', 'Google canonical': 'Канонічний (Google)', 'Sitemaps': 'Sitemaps', 'Referring URLs': 'URL, що посилаються', 'Mobile usability': 'Мобільна версія',
    'Rich results': 'Розширені результати', 'Open full report in Search Console ↗': 'Відкрити повний звіт у Search Console ↗', 'Canonical differs': 'Канонічний відрізняється',
    'No matching property in this account': 'В акаунті немає відповідного ресурсу', 'Google sign-in needed': 'Потрібно увійти в Google', 'Google session expired': 'Сесія Google закінчилася',
    'Submitted and indexed': 'Надіслано й проіндексовано', 'Crawled - currently not indexed': 'Проскановано, але поки не проіндексовано', 'Not found (404)': 'Не знайдено (404)',
    'Checking sitemaps…': 'Перевіряю sitemaps…', 'All sitemaps look healthy': 'Усі sitemaps у порядку', 'Refresh': 'Оновити', 'Status': 'Статус', 'Submitted URLs': 'Надіслано URL',
    'Errors': 'Помилки', 'Warnings': 'Попередження', 'Last read by Google': 'Google читав', 'Filter sites': 'Фільтр сайтів', 'OK': 'OK', 'Not read 14+ days': 'Не читався 14+ днів',
    'No sitemap': 'Немає sitemap', 'Failed to load': 'Не завантажилося', 'pending': 'у черзі', 'index': 'індекс',
    "Sitemaps submitted in Search Console. Google's API does not report page indexing counts; use Inspect URL for single pages.": 'Sitemaps, надіслані в Search Console. API Google не віддає кількість проіндексованих сторінок, окремі сторінки перевіряйте в «Перевірці URL».',
    'Connect Search Console': 'Підключення Search Console', 'Your Google account': 'Ваш акаунт Google', 'OAuth client ID': 'OAuth client ID',
    'Connect Google account': 'Підключити акаунт Google', 'Reconnect': 'Перепідключити', 'Disconnect and use demo': 'Відключити й відкрити демо', 'Reload demo data': 'Перезавантажити демо-дані',
    'You are looking at demo data with made-up sites.': 'Зараз показано демо-дані з вигаданими сайтами.', 'Your Google session ended. Reconnect to sync.': 'Сесія Google закінчилася. Перепідключіться, щоб оновити дані.',
    'Read-only access (': 'Доступ лише на читання (', '). Data goes straight from Google to this browser and is cached here in IndexedDB. Nothing is sent anywhere else.': '). Дані йдуть напряму з Google у цей браузер і кешуються тут в IndexedDB. Більше нікуди нічого не надсилається.',
    'One-time setup in Google Cloud': 'Одноразове налаштування в Google Cloud', 'Open': 'Відкрийте', 'and enable it for a project.': 'і ввімкніть його для проєкту.',
    'Set up the': 'Налаштуйте', ': External, add yourself and teammates as test users.': ': External, додайте себе й колег як тестових користувачів.',
    'Create': 'Створіть', '→ OAuth client ID → Web application.': '→ OAuth client ID → Web application.', 'Under Authorized JavaScript origins add': 'В Authorized JavaScript origins додайте',
    '(and': '(і', 'for local work).': 'для локальної роботи).', 'Paste the client ID here and connect.': 'Вставте сюди client ID і підключіться.',
    'Cache': 'Кеш', 'Clear cached data': 'Очистити кеш', 'Connect your Google account to load your Search Console properties.': 'Підключіть акаунт Google, щоб завантажити ресурси Search Console.',
    'No Search Console properties found for this account.': 'У цьому акаунті немає ресурсів Search Console.', 'Settings': 'Налаштування',
    '← All sites': '← Усі сайти', 'Edit tags': 'Змінити теги', 'Open in Search Console ↗': 'Відкрити в Search Console ↗',
    'Queries': 'Запити', 'Pages': 'Сторінки', 'Countries': 'Країни', 'Devices': 'Пристрої', 'Copy CSV': 'Копіювати CSV', 'Download CSV': 'Завантажити CSV',
    'Query': 'Запит', 'Page': 'Сторінка', 'Country': 'Країна', 'Device': 'Пристрій', 'Δ clicks': 'Δ кліків', 'Δ pos.': 'Δ поз.', 'Filter rows': 'Фільтр рядків',
    'Nothing matches.': 'Нічого не знайдено.', 'new': 'новий', 'lost': 'зник', 'Mobile': 'Мобільні', 'Desktop': "Комп'ютери", 'Tablet': 'Планшети',
    'Last day': 'Останній день', 'Last 3 days': 'Останні 3 дні', 'Last 7 days': 'Останні 7 днів', 'Last 14 days': 'Останні 14 днів', 'Last 28 days': 'Останні 28 днів',
    'Last 3 months': 'Останні 3 місяці', 'Last 6 months': 'Останні 6 місяців', 'Last 12 months': 'Останні 12 місяців', 'Last 16 months': 'Останні 16 місяців',
    'Custom': 'Свій період', 'Compare to': 'Порівняти з', 'Previous period': 'Попередній період', 'Same period last year': 'Той самий період рік тому', 'Custom range': 'Свій діапазон',
    'No comparison': 'Без порівняння', 'Cancel': 'Скасувати', 'Apply': 'Застосувати', 'vs previous': 'до минулого', 'vs last year': 'до минулого року',
    'Search type': 'Тип пошуку', 'Web': 'Веб', 'Image': 'Зображення', 'Video': 'Відео', 'News tab': 'Вкладка «Новини»', 'Discover': 'Discover', 'Google News': 'Google Новини',
    'All countries': 'Усі країни', 'All devices': 'Усі пристрої', 'Page URL contains': 'URL сторінки містить', 'Clear all': 'Скинути все',
    'Filters apply to every site, chart and table. Each filter set is cached separately.': 'Фільтри діють на всі сайти, графіки й таблиці. Кожен набір фільтрів кешується окремо.',
    'Add': 'Додати', 'Existing tags': 'Наявні теги', 'Done': 'Готово', 'Remove tag': 'Видалити тег', 'New tag, e.g. Clinics': 'Новий тег, наприклад «Клініки»',
    'No tags yet': 'Тегів поки немає', 'System theme (click to switch)': 'Тема як у системі (натисніть, щоб змінити)', 'Light theme (click to switch)': 'Світла тема (натисніть, щоб змінити)',
    'Dark theme (click to switch)': 'Темна тема (натисніть, щоб змінити)', 'Language': 'Мова',
    'Cache cleared': 'Кеш очищено', 'Copy was blocked by the browser': 'Браузер заблокував копіювання', 'Download blocked here, use Copy CSV': 'Завантаження заблоковано, скористайтеся «Копіювати CSV»',
    'Paste an OAuth client ID ending in .apps.googleusercontent.com': 'Вставте OAuth client ID, що закінчується на .apps.googleusercontent.com',
    'Paste one or more full URLs starting with https://': 'Вставте один або кілька повних URL, що починаються з https://', 'Results copied': 'Результати скопійовано', 'CSV copied': 'CSV скопійовано',
    'Domain property': 'Ресурс-домен', 'URL-prefix property': 'Ресурс із префіксом URL', 'Sign-in window was closed': 'Вікно входу закрито',
    'Ukraine': 'Україна', 'United States': 'США', 'United Kingdom': 'Велика Британія', 'Germany': 'Німеччина', 'Poland': 'Польща', 'France': 'Франція', 'Italy': 'Італія', 'Spain': 'Іспанія',
    'Netherlands': 'Нідерланди', 'Canada': 'Канада', 'Australia': 'Австралія', 'India': 'Індія', 'Turkey': 'Туреччина', 'Kazakhstan': 'Казахстан', 'Moldova': 'Молдова', 'Romania': 'Румунія',
    'Czechia': 'Чехія', 'Austria': 'Австрія', 'Switzerland': 'Швейцарія', 'Belgium': 'Бельгія', 'Sweden': 'Швеція', 'Norway': 'Норвегія', 'Finland': 'Фінляндія', 'Denmark': 'Данія',
    'Portugal': 'Португалія', 'Ireland': 'Ірландія', 'Israel': 'Ізраїль', 'UAE': 'ОАЕ', 'Brazil': 'Бразилія', 'Mexico': 'Мексика', 'Japan': 'Японія', 'Georgia': 'Грузія',
    'Lithuania': 'Литва', 'Latvia': 'Латвія', 'Estonia': 'Естонія',
    "Almost top 3": "Майже в топ-3",
    "Low CTR": "Низький CTR",
    "Cannibalization": "Канібалізація",
    "Decaying pages": "Сторінки, що згасають",
    "Queries at positions 4–20 with enough impressions. “Extra clicks” is roughly what reaching position 3 would add.": "Запити на позиціях 4–20 з помітною кількістю показів. «Дод. кліки» — приблизно стільки додасть вихід на 3-тю позицію.",
    "Queries in the top 10 whose CTR is under half of what is typical for their position. Often a title or snippet problem.": "Запити в топ-10, у яких CTR менший за половину звичайного для їхньої позиції. Часто справа в title або сніпеті.",
    "Queries where two or more pages of this site each get at least 10% of the impressions.": "Запити, за якими дві й більше сторінок сайту отримують кожна не менше 10% показів.",
    "Pages whose clicks fell week after week for the last 4 weeks of data, by at least 30%.": "Сторінки, у яких кліки падали тиждень за тижнем останні 4 тижні, загалом щонайменше на 30%.",
    "Extra clicks": "Дод. кліки",
    "Typical CTR": "Звичайний CTR",
    "Missed clicks": "Втрачено кліків",
    "4 weeks": "4 тижні",
    "First week": "Перший тиждень",
    "Last week": "Останній тиждень",
    "Nothing found for this period. That is good news.": "За цей період нічого не знайдено. І це добре.",
    "Brand vs non-brand": "Бренд і не бренд",
    "Add brand words, separated by commas, to split clicks.": "Впишіть брендові слова через кому, щоб розділити кліки.",
    "Brand": "Бренд",
    "Non-brand": "Не бренд",
    "From the query table. Google hides rare queries, so totals are lower than in the chart.": "За таблицею запитів. Google приховує рідкісні запити, тому суми менші, ніж на графіку.",
    "brand, brand name or /regex/": "бренд, назва або /регулярка/",
    "Brand words": "Брендові слова",
    "Notes": "Нотатки",
    "Notes appear as markers on the charts, so you can match changes with your own work.": "Нотатки видно позначками на графіках, щоб зіставляти зміни зі своєю роботою.",
    "What changed, e.g. new titles on category pages": "Що змінили, наприклад нові title на категоріях",
    "Note": "Нотатка",
    "Applies to": "Стосується",
    "This site": "Цей сайт",
    "All sites": "Усі сайти",
    "No notes yet.": "Нотаток поки немає.",
    "all sites": "усі сайти",
    "Delete note": "Видалити нотатку",
    "+ Note": "+ Нотатка",
    "Date": "Дата",
    "Backup settings": "Резервна копія налаштувань",
    "Tags, pins, notes, brand words, alert rules, filters and preferences in one file. Your Google sign-in is not included.": "Теги, закріплення, нотатки, брендові слова, правила алертів, фільтри й налаштування в одному файлі. Вхід у Google туди не потрапляє.",
    "Export settings": "Експорт налаштувань",
    "Import settings": "Імпорт налаштувань",
    "Settings imported": "Налаштування імпортовано",
    "This is not a SERPdeck settings file": "Це не файл налаштувань SERPdeck",
    "Settings copied": "Налаштування скопійовано",
    'Clinics': 'Клініки', 'E-commerce': 'E-commerce', 'Education': 'Освіта', 'Hotels': 'Готелі', 'Local services': 'Локальні послуги', 'Media': 'Медіа', 'Tile installers': 'Укладання плитки', 'Travel': 'Подорожі',
    "Open in Pulsedeck": "Відкрити в Pulsedeck",
  },
};

// Added with tracked queries, page groups, the world map, Excel export and bulk inspection.
Object.assign(D.ru, {
  'Tracked': 'Отслеживание', 'Tracked queries': 'Отслеживаемые запросы', 'Page groups': 'Группы страниц', 'New & lost': 'Новые и потерянные',
  'Quick filter': 'Быстрый фильтр', 'Questions': 'Вопросы', 'Long tail, 4+ words': 'Длинный хвост, 4+ слова', 'Brand only': 'Только бренд', 'Without brand': 'Без бренда', 'With numbers': 'С цифрами',
  'Copy': 'Копировать', 'Daily data as Excel': 'Данные по дням в Excel', 'Daily data as CSV': 'Данные по дням в CSV', 'Click change': 'Изменение кликов',
  'Hover a country for numbers': 'Наведите на страну, чтобы увидеть цифры', 'World map': 'Карта мира', 'Fewer clicks': 'Меньше кликов', 'More clicks': 'Больше кликов', 'No data': 'Нет данных',
  'Map could not load.': 'Карта не загрузилась.', 'Stop tracking': 'Не отслеживать', 'Track this query': 'Отслеживать запрос', 'Query tracked. See it under Tracked.': 'Запрос добавлен. Он в разделе «Отслеживание».',
  'Impr. before': 'Показы до', 'Clicks before': 'Клики до', 'Edit groups': 'Изменить группы', 'Group': 'Группа', 'Share of clicks': 'Доля кликов', 'Chart': 'График', 'Other pages': 'Остальные страницы',
  'Queries that appear in only one of the two periods, among the top 5,000 Google returns. Rare queries come and go, so look at the ones with real volume.': 'Запросы, которые есть только в одном из двух периодов, среди 5 000 запросов, которые отдаёт Google. Редкие запросы то появляются, то пропадают, так что смотрите на те, у которых есть объём.',
  'Pages are grouped by your rules, first match wins. Groups apply to every site.': 'Страницы сгруппированы по вашим правилам, срабатывает первое подходящее. Группы общие для всех сайтов.',
  'No groups yet, so pages are grouped by their first folder. Add your own rules to group by section.': 'Своих групп пока нет, поэтому страницы сгруппированы по первой папке в URL. Добавьте правила, чтобы группировать по разделам.',
  'This tab compares two periods. Pick a comparison in the date menu.': 'Эта вкладка сравнивает два периода. Выберите сравнение в меню дат.',
  'Nothing found for this period.': 'За этот период ничего не найдено.',
  'Each rule is matched against the page path, like': 'Правило проверяется по пути страницы, например', '. Plain text matches anywhere in the path,': '. Обычный текст ищется в любом месте пути,',
  'is a regular expression, and': '— регулярное выражение, а', 'in front means “does not match”. The first matching group wins.': 'в начале означает «не подходит». Срабатывает первая подходящая группа.',
  'Group name, e.g. Blog': 'Название группы, например Блог', 'Delete group': 'Удалить группу', 'Add group': 'Добавить группу', 'Use folders instead': 'Группировать по папкам', 'Save': 'Сохранить',
  'Page URL': 'URL страницы', 'blog, /regex/ or !exclude': 'blog, /regex/ или !исключить', 'price, /цена|price/ or !brand': 'цена, /цена|price/ или !бренд',
  'Text matches anywhere,': 'Текст ищется в любом месте,', 'is a regular expression,': '— регулярное выражение,',
  'in front excludes. Filters apply to every site, chart and table. A query filter leaves out the rare queries Google hides, so totals get smaller.': 'в начале исключает. Фильтры действуют на все сайты, графики и таблицы. Фильтр по запросу не учитывает редкие запросы, которые Google скрывает, поэтому итоги становятся меньше.',
  'Filter rows: text, /regex/, !exclude': 'Фильтр строк: текст, /regex/, !исключить',
  'Follow the position of important queries day by day.': 'Следите за позициями важных запросов день за днём.', 'Query, exactly as people search it': 'Запрос, точно как его ищут люди', 'Track': 'Отслеживать',
  'Position by day': 'Позиция по дням', 'Last day': 'Последний день', 'No impressions': 'Нет показов',
  "Nothing tracked yet. Click the star next to a query in any site's Queries tab, or add one above.": 'Пока ничего не отслеживается. Нажмите звёздочку у запроса на вкладке «Запросы» любого сайта или добавьте запрос выше.',
  'Position is the average for the period, weighted by impressions. Days without impressions are gaps. Click a row for the full chart.': 'Позиция средняя за период, с учётом показов. Дни без показов идут разрывами. Нажмите на строку, чтобы открыть график.',
  'Choose a site and type a query': 'Выберите сайт и введите запрос', 'Nothing to export': 'Нечего выгружать',
  'Paste up to 2,000 URLs, one per line, or load the top pages of a property. Google allows 2,000 inspections a day per property.': 'Вставьте до 2 000 URL, по одному в строке, или загрузите топ страниц ресурса. Google разрешает 2 000 проверок в день на ресурс.',
  'Load top pages': 'Загрузить топ страниц', 'Choose a property first': 'Сначала выберите ресурс', 'Stop': 'Остановить', 'Waiting': 'В очереди', 'Daily quota reached': 'Дневной лимит исчерпан', 'Stopped': 'Остановлено',
  'Google’s daily inspection limit was reached. The rest can be checked tomorrow.': 'Дневной лимит проверок Google исчерпан. Остальное можно проверить завтра.',
  'How many pages': 'Сколько страниц', 'Unknown': 'Неизвестно',
});
Object.assign(D.uk, {
  'Tracked': 'Відстеження', 'Tracked queries': 'Відстежувані запити', 'Page groups': 'Групи сторінок', 'New & lost': 'Нові та втрачені',
  'Quick filter': 'Швидкий фільтр', 'Questions': 'Запитання', 'Long tail, 4+ words': 'Довгий хвіст, 4+ слова', 'Brand only': 'Лише бренд', 'Without brand': 'Без бренду', 'With numbers': 'З цифрами',
  'Copy': 'Копіювати', 'Daily data as Excel': 'Дані по днях в Excel', 'Daily data as CSV': 'Дані по днях у CSV', 'Click change': 'Зміна кліків',
  'Hover a country for numbers': 'Наведіть на країну, щоб побачити цифри', 'World map': 'Карта світу', 'Fewer clicks': 'Менше кліків', 'More clicks': 'Більше кліків', 'No data': 'Немає даних',
  'Map could not load.': 'Карта не завантажилася.', 'Stop tracking': 'Не відстежувати', 'Track this query': 'Відстежувати запит', 'Query tracked. See it under Tracked.': 'Запит додано. Він у розділі «Відстеження».',
  'Impr. before': 'Покази до', 'Clicks before': 'Кліки до', 'Edit groups': 'Змінити групи', 'Group': 'Група', 'Share of clicks': 'Частка кліків', 'Chart': 'Графік', 'Other pages': 'Інші сторінки',
  'Queries that appear in only one of the two periods, among the top 5,000 Google returns. Rare queries come and go, so look at the ones with real volume.': 'Запити, які є лише в одному з двох періодів, серед 5 000 запитів, які віддає Google. Рідкісні запити то з’являються, то зникають, тож дивіться на ті, що мають обсяг.',
  'Pages are grouped by your rules, first match wins. Groups apply to every site.': 'Сторінки згруповано за вашими правилами, спрацьовує перше відповідне. Групи спільні для всіх сайтів.',
  'No groups yet, so pages are grouped by their first folder. Add your own rules to group by section.': 'Своїх груп поки немає, тому сторінки згруповано за першою папкою в URL. Додайте правила, щоб групувати за розділами.',
  'This tab compares two periods. Pick a comparison in the date menu.': 'Ця вкладка порівнює два періоди. Виберіть порівняння в меню дат.',
  'Nothing found for this period.': 'За цей період нічого не знайдено.',
  'Each rule is matched against the page path, like': 'Правило перевіряється за шляхом сторінки, наприклад', '. Plain text matches anywhere in the path,': '. Звичайний текст шукається в будь-якому місці шляху,',
  'is a regular expression, and': '— регулярний вираз, а', 'in front means “does not match”. The first matching group wins.': 'на початку означає «не підходить». Спрацьовує перша відповідна група.',
  'Group name, e.g. Blog': 'Назва групи, наприклад Блог', 'Delete group': 'Видалити групу', 'Add group': 'Додати групу', 'Use folders instead': 'Групувати за папками', 'Save': 'Зберегти',
  'Page URL': 'URL сторінки', 'blog, /regex/ or !exclude': 'blog, /regex/ або !виключити', 'price, /цена|price/ or !brand': 'ціна, /ціна|price/ або !бренд',
  'Text matches anywhere,': 'Текст шукається в будь-якому місці,', 'is a regular expression,': '— регулярний вираз,',
  'in front excludes. Filters apply to every site, chart and table. A query filter leaves out the rare queries Google hides, so totals get smaller.': 'на початку виключає. Фільтри діють на всі сайти, графіки й таблиці. Фільтр за запитом не враховує рідкісні запити, які Google приховує, тому підсумки менші.',
  'Filter rows: text, /regex/, !exclude': 'Фільтр рядків: текст, /regex/, !виключити',
  'Follow the position of important queries day by day.': 'Стежте за позиціями важливих запитів день за днем.', 'Query, exactly as people search it': 'Запит, точно як його шукають люди', 'Track': 'Відстежувати',
  'Position by day': 'Позиція по днях', 'Last day': 'Останній день', 'No impressions': 'Немає показів',
  "Nothing tracked yet. Click the star next to a query in any site's Queries tab, or add one above.": 'Поки нічого не відстежується. Натисніть зірочку біля запиту на вкладці «Запити» будь-якого сайту або додайте запит вище.',
  'Position is the average for the period, weighted by impressions. Days without impressions are gaps. Click a row for the full chart.': 'Позиція середня за період, з урахуванням показів. Дні без показів ідуть розривами. Натисніть на рядок, щоб відкрити графік.',
  'Choose a site and type a query': 'Виберіть сайт і введіть запит', 'Nothing to export': 'Немає що вивантажувати',
  'Paste up to 2,000 URLs, one per line, or load the top pages of a property. Google allows 2,000 inspections a day per property.': 'Вставте до 2 000 URL, по одному в рядку, або завантажте топ сторінок ресурсу. Google дозволяє 2 000 перевірок на день для ресурсу.',
  'Load top pages': 'Завантажити топ сторінок', 'Choose a property first': 'Спершу виберіть ресурс', 'Stop': 'Зупинити', 'Waiting': 'У черзі', 'Daily quota reached': 'Денний ліміт вичерпано', 'Stopped': 'Зупинено',
  'Google’s daily inspection limit was reached. The rest can be checked tomorrow.': 'Денний ліміт перевірок Google вичерпано. Решту можна перевірити завтра.',
  'How many pages': 'Скільки сторінок', 'Unknown': 'Невідомо',
});

Object.assign(D.ru, {
  'Unusual days:': 'Необычные дни:', 'Click a day to see what changed.': 'Нажмите на день, чтобы увидеть, что изменилось.', 'Close': 'Закрыть',
  'Unusual days, last 2 weeks of data': 'Необычные дни за последние 2 недели данных', 'Compared with the same weekday in the 4 weeks before': 'Сравнение с тем же днём недели за 4 недели до этого',
  'data not final': 'данные не окончательные', 'Google may still be adding data for this day': 'Google ещё может дополнять данные за этот день',
  'This is one of the last two days. Google may still be adding data for it, so the numbers can still change.': 'Это один из двух последних дней. Google ещё может дополнять данные, так что цифры могут измениться.',
  'Looking at queries, pages and countries for that day…': 'Смотрю запросы, страницы и страны за этот день…',
  "Clicks that day compared with the daily average of the 7 days before.": 'Клики в этот день против среднего за день по 7 дням до него.',
  "Impressions that day compared with the daily average of the 7 days before.": 'Показы в этот день против среднего за день по 7 дням до него.',
  'That day': 'В этот день', 'Usual': 'Обычно', 'Change': 'Изменение', 'No single row stands out.': 'Ни одна строка заметно не выделяется.', 'Query': 'Запрос', 'Page': 'Страница', 'Country': 'Страна',
});
Object.assign(D.uk, {
  'Unusual days:': 'Незвичайні дні:', 'Click a day to see what changed.': 'Натисніть на день, щоб побачити, що змінилося.', 'Close': 'Закрити',
  'Unusual days, last 2 weeks of data': 'Незвичайні дні за останні 2 тижні даних', 'Compared with the same weekday in the 4 weeks before': 'Порівняння з тим самим днем тижня за 4 тижні до цього',
  'data not final': 'дані не остаточні', 'Google may still be adding data for this day': 'Google ще може доповнювати дані за цей день',
  'This is one of the last two days. Google may still be adding data for it, so the numbers can still change.': 'Це один із двох останніх днів. Google ще може доповнювати дані, тож цифри можуть змінитися.',
  'Looking at queries, pages and countries for that day…': 'Дивлюся запити, сторінки та країни за цей день…',
  "Clicks that day compared with the daily average of the 7 days before.": 'Кліки цього дня проти середнього за день за 7 днів до нього.',
  "Impressions that day compared with the daily average of the 7 days before.": 'Покази цього дня проти середнього за день за 7 днів до нього.',
  'That day': 'Цього дня', 'Usual': 'Зазвичай', 'Change': 'Зміна', 'No single row stands out.': 'Жоден рядок помітно не виділяється.', 'Query': 'Запит', 'Page': 'Сторінка', 'Country': 'Країна',
});

Object.assign(D.ru, {
  "Snippets": "Сниппеты",
  "AI": "AI",
  "AI in Search": "AI в поиске",
  "AI Overviews and AI Mode": "AI Overviews и AI Mode",
  "Pages in the top 10 that get far fewer clicks than usual for their positions, with the queries they show for. Rewrite the title and description for those queries; check if a rich result or an AI answer takes the clicks.": "Страницы в топ-10, которые получают намного меньше кликов, чем обычно для их позиций, и запросы, по которым они показываются. Перепишите title и description под эти запросы и проверьте, не забирает ли клики расширенный сниппет или AI-ответ.",
  "Google hides the queries for this page.": "Google скрывает запросы для этой страницы.",
  "Pages shown in AI Overviews and AI Mode. Google reports these since 18 May 2026, without queries or positions. They are already part of the normal totals; the share is the part of the page’s impressions that came from AI.": "Страницы, показанные в AI Overviews и AI Mode. Google отдаёт эти данные с 18 мая 2026 года, без запросов и позиций. Они уже входят в обычные итоги; доля показывает, какая часть показов страницы пришлась на AI.",
  "Google reports AI data only for the Web and Discover search types. Change the search type in Filters.": "Google отдаёт AI-данные только для типов поиска «Веб» и Discover. Поменяйте тип поиска в фильтрах.",
  "Google reports AI data only for the Web and Discover search types.": "Google отдаёт AI-данные только для типов поиска «Веб» и Discover.",
  "All sites": "Все сайты",
  "AI clicks": "AI-клики",
  "AI impr.": "AI-показы",
  "AI impressions": "AI-показы",
  "Δ impr.": "Δ показов",
  "AI CTR": "AI CTR",
  "Share of impr.": "Доля показов",
  "Share of impressions": "Доля показов",
  "Clicks and impressions from AI Overviews and AI Mode, as Google reports them since 18 May 2026. Google gives no queries and no positions for AI. These numbers are already part of the normal totals; the share shows how much of a site's impressions came from AI.": "Клики и показы из AI Overviews и AI Mode, как их отдаёт Google с 18 мая 2026 года. Запросов и позиций для AI Google не даёт. Эти цифры уже входят в обычные итоги; доля показывает, какая часть показов сайта пришлась на AI.",
  "The query filter does not apply here.": "Фильтр по запросу здесь не действует.",
  "Switch to Web": "Переключить на «Веб»",
  "Google has AI data only from 18 May 2026. Pick a later period.": "AI-данные у Google есть только с 18 мая 2026 года. Выберите более поздний период.",
  "Change dates": "Изменить даты",
  "Daily AI clicks and impressions": "AI-клики и показы по дням",
  "Failed to load": "Не загрузилось",
  "No AI impressions": "Нет AI-показов",
  "Trend": "Тренд",
});
Object.assign(D.uk, {
  "Snippets": "Сніпети",
  "AI": "AI",
  "AI in Search": "AI у пошуку",
  "AI Overviews and AI Mode": "AI Overviews і AI Mode",
  "Pages in the top 10 that get far fewer clicks than usual for their positions, with the queries they show for. Rewrite the title and description for those queries; check if a rich result or an AI answer takes the clicks.": "Сторінки в топ-10, які отримують набагато менше кліків, ніж зазвичай для їхніх позицій, і запити, за якими вони показуються. Перепишіть title і description під ці запити та перевірте, чи не забирає кліки розширений сніпет або AI-відповідь.",
  "Google hides the queries for this page.": "Google приховує запити для цієї сторінки.",
  "Pages shown in AI Overviews and AI Mode. Google reports these since 18 May 2026, without queries or positions. They are already part of the normal totals; the share is the part of the page’s impressions that came from AI.": "Сторінки, показані в AI Overviews і AI Mode. Google віддає ці дані з 18 травня 2026 року, без запитів і позицій. Вони вже входять у звичайні підсумки; частка показує, яка частина показів сторінки припала на AI.",
  "Google reports AI data only for the Web and Discover search types. Change the search type in Filters.": "Google віддає AI-дані лише для типів пошуку «Веб» і Discover. Змініть тип пошуку у фільтрах.",
  "Google reports AI data only for the Web and Discover search types.": "Google віддає AI-дані лише для типів пошуку «Веб» і Discover.",
  "All sites": "Усі сайти",
  "AI clicks": "AI-кліки",
  "AI impr.": "AI-покази",
  "AI impressions": "AI-покази",
  "Δ impr.": "Δ показів",
  "AI CTR": "AI CTR",
  "Share of impr.": "Частка показів",
  "Share of impressions": "Частка показів",
  "Clicks and impressions from AI Overviews and AI Mode, as Google reports them since 18 May 2026. Google gives no queries and no positions for AI. These numbers are already part of the normal totals; the share shows how much of a site's impressions came from AI.": "Кліки й покази з AI Overviews і AI Mode, як їх віддає Google з 18 травня 2026 року. Запитів і позицій для AI Google не дає. Ці цифри вже входять у звичайні підсумки; частка показує, яка частина показів сайту припала на AI.",
  "The query filter does not apply here.": "Фільтр за запитом тут не діє.",
  "Switch to Web": "Перемкнути на «Веб»",
  "Google has AI data only from 18 May 2026. Pick a later period.": "AI-дані в Google є лише з 18 травня 2026 року. Виберіть пізніший період.",
  "Change dates": "Змінити дати",
  "Daily AI clicks and impressions": "AI-кліки й покази по днях",
  "Failed to load": "Не завантажилося",
  "No AI impressions": "Немає AI-показів",
  "Trend": "Тренд",
});

Object.assign(D.ru, {
  "Content gaps": "Контент-гэпы",
  "Topics where the site shows in Google but not on the first page, and no page answers them well. Judged by page URLs and the queries each page shows for, without reading the pages, so check before you write. “Extra clicks” is roughly what position 5 would add.": "Темы, по которым сайт виден в Google, но не на первой странице, и хорошей страницы под них нет. Судим по URL и по запросам, по которым показывается каждая страница, сами страницы не читаем, поэтому проверьте, прежде чем писать. «Доп. клики» — примерно столько даст 5-я позиция.",
  "Add brand words above to leave brand queries out.": "Добавьте слова бренда выше, чтобы убрать брендовые запросы.",
  "Topic": "Тема",
  "What to do": "Что делать",
  "Create a page": "Создать страницу",
  "Promote the right page": "Продвинуть нужную страницу",
  "Rework the page": "Доработать страницу",
});
Object.assign(D.uk, {
  "Content gaps": "Контент-гепи",
  "Topics where the site shows in Google but not on the first page, and no page answers them well. Judged by page URLs and the queries each page shows for, without reading the pages, so check before you write. “Extra clicks” is roughly what position 5 would add.": "Теми, за якими сайт видно в Google, але не на першій сторінці, і доброї сторінки під них немає. Судимо за URL і за запитами, за якими показується кожна сторінка, самі сторінки не читаємо, тож перевірте, перш ніж писати. «Дод. кліки» — приблизно стільки дасть 5-та позиція.",
  "Add brand words above to leave brand queries out.": "Додайте слова бренду вище, щоб прибрати брендові запити.",
  "Topic": "Тема",
  "What to do": "Що робити",
  "Create a page": "Створити сторінку",
  "Promote the right page": "Просунути потрібну сторінку",
  "Rework the page": "Доопрацювати сторінку",
});

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MGEN = {
  ru: ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'],
  uk: ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'],
};
const KIND = { ru: { core: 'Основной апдейт', spam: 'Спам-апдейт', Discover: 'Апдейт Discover' }, uk: { core: 'Основний апдейт', spam: 'Спам-апдейт', Discover: 'Апдейт Discover' } };

// Text with numbers in it. Each entry: [regex, (lang, ...groups) => string].
const PATTERNS = [
  [/^(January|February|March|April|May|June|July|August|September|October|November|December) (\d{4}) (core|spam|Discover)( update)?$/,
    (l, m, y, k) => `${KIND[l][k]} ${MGEN[l][MONTHS.indexOf(m)]} ${y}`],
  [/^Clicks (up|down) ([\d.]+)% across (\d+) sites?$/, (l, d, p, n) => l === 'ru' ? `Клики ${d === 'up' ? 'выросли' : 'упали'} на ${p}% по ${n} ${pl(l, n, { ru: ['сайту', 'сайтам', 'сайтам'] })}` : `Кліки ${d === 'up' ? 'зросли' : 'впали'} на ${p}% по ${n} ${pl(l, n, { uk: ['сайту', 'сайтах', 'сайтах'] })}`],
  [/^Clicks flat across (\d+) sites?$/, (l, n) => (l === 'ru' ? 'Клики без изменений по ' : 'Кліки без змін по ') + `${n} ${pl(l, n, { ru: ['сайту', 'сайтам', 'сайтам'], uk: ['сайту', 'сайтах', 'сайтах'] })}`],
  [/^([\d,]+) clicks across (\d+) sites?$/, (l, c, n) => `${c} ${pl(l, c, W.click)} по ${n} ${pl(l, n, { ru: ['сайту', 'сайтам', 'сайтам'], uk: ['сайту', 'сайтах', 'сайтах'] })}`],
  [/^([\d,]+) clicks$/, (l, c) => `${c} ${pl(l, c, W.click)}`],
  [/^(\d+) sites?$/, (l, n) => `${n} ${pl(l, n, W.site)}`],
  [/^(\d+) sites? dropping$/, (l, n) => l === 'ru' ? `${n} ${pl(l, n, W.site)} падают` : `${n} ${pl(l, n, W.site)} падають`],
  [/^(\d+) days?$/, (l, n) => `${n} ${pl(l, n, W.day)}`],
  [/^(\d+) of (\d+)$/, (l, a, b) => l === 'ru' ? `${a} из ${b}` : `${a} з ${b}`],
  [/^Showing (\d+) of (\d+) rows( · export for the rest)?$/, (l, a, b, x) => (l === 'ru' ? `Показано ${a} из ${b} ${pl(l, b, W.row)}` : `Показано ${a} з ${b} ${pl(l, b, W.row)}`) + (x ? (l === 'ru' ? ' · остальное в экспорте' : ' · решту в експорті') : '')],
  [/^Syncing (\d+) of (\S+) sites…$/, (l, a, b) => l === 'ru' ? `Синхронизация: ${a} из ${b} сайтов…` : `Синхронізація: ${a} з ${b} сайтів…`],
  [/^(\d+) sites? need attention$/, (l, n) => l === 'ru' ? `${n} ${pl(l, n, W.site)} требуют внимания` : `${n} ${pl(l, n, W.site)} потребують уваги`],
  [/^(\d+) sites? (lost|gained|slipped in|improved) (clicks|impressions|average position)$/, (l, n, v, m) => {
    const met = { ru: { clicks: 'кликах', impressions: 'показах', 'average position': 'средней позиции' }, uk: { clicks: 'кліках', impressions: 'показах', 'average position': 'середній позиції' } }[l][m];
    const verb = { ru: { lost: 'потеряли в', gained: 'выросли в', 'slipped in': 'просели в', improved: 'улучшились в' }, uk: { lost: 'втратили в', gained: 'виросли в', 'slipped in': 'просіли в', improved: 'покращилися в' } }[l][v];
    return `${n} ${pl(l, n, W.site)} ${verb} ${met}`;
  }],
  [/^(\d+) sites? dropped more than (\d+)%$/, (l, n, p) => l === 'ru' ? `${n} ${pl(l, n, W.site)} упали больше чем на ${p}%` : `${n} ${pl(l, n, W.site)} впали більш ніж на ${p}%`],
  [/^No site dropped more than (\d+)%$/, (l, p) => l === 'ru' ? `Ни один сайт не упал больше чем на ${p}%` : `Жоден сайт не впав більш ніж на ${p}%`],
  [/^(Clicks|Impressions) over the last (\d+) days of data against the \d+ days before$/, (l, m, n) => l === 'ru' ? `${m === 'Clicks' ? 'Клики' : 'Показы'} за последние ${n} дней данных против ${n} дней до них` : `${m === 'Clicks' ? 'Кліки' : 'Покази'} за останні ${n} днів даних проти ${n} днів до них`],
  [/^(\d+) of (\d+) checked( · (\d+) of (\d+) indexed)?$/, (l, a, b, _, c, d) => (l === 'ru' ? `Проверено ${a} из ${b}` : `Перевірено ${a} з ${b}`) + (c ? (l === 'ru' ? ` · в индексе ${c} из ${d}` : ` · в індексі ${c} з ${d}`) : '')],
  [/^Crawled (.+)$/, (l, d) => (l === 'ru' ? 'Сканирование ' : 'Сканування ') + d],
  [/^Connected · (\d+) properties$/, (l, n) => l === 'ru' ? `Подключено · ресурсов: ${n}` : `Підключено · ресурсів: ${n}`],
  [/^Daily data for (\d+) sites is stored in this browser\. It refreshes every 6 hours or when you press refresh\.$/, (l, n) => l === 'ru' ? `Данные по дням для ${n} ${pl(l, n, W.site)} хранятся в этом браузере. Они обновляются раз в 6 часов или по кнопке обновления.` : `Дані по днях для ${n} ${pl(l, n, W.site)} зберігаються в цьому браузері. Вони оновлюються раз на 6 годин або кнопкою оновлення.`],
  [/^(\d+) sites? failed to load: (.*)$/, (l, n, e) => l === 'ru' ? `Не загрузилось ${n} ${pl(l, n, W.site)}: ${e}` : `Не завантажилося ${n} ${pl(l, n, W.site)}: ${e}`],
  [/^Data runs (.+) – (.+)\. Google adds each day about two days late\.$/, (l, a, b) => (b = b.replace(/\.$/, ''), l === 'ru') ? `Данные есть с ${a} по ${b}. Google добавляет каждый день примерно с опозданием в два дня.` : `Дані є з ${a} по ${b}. Google додає кожен день приблизно із запізненням у два дні.`],
  [/^Show (.+) dashed$/, (l, r) => l === 'ru' ? `Пунктиром ${r}` : `Пунктиром ${r}`],
  [/^Dashed: (.+)$/, (l, r) => (l === 'ru' ? 'Пунктир: ' : 'Пунктир: ') + r],
  [/^\+ (.+)$/, (l, x) => '+ ' + tr(x)],
  [/^(.+) ×$/, (l, x) => tr(x) + ' ×'],
  [/^Tags for (.+)$/, (l, s) => (l === 'ru' ? 'Теги для ' : 'Теги для ') + s],
  [/^Demo data: (\d+) made-up sites\.$/, (l, n) => l === 'ru' ? `Демо-данные: ${n} выдуманных ${pl(l, n, W.site)}.` : `Демо-дані: ${n} вигаданих ${pl(l, n, W.site)}.`],
  [/^(System|Light|Dark) theme, click to switch$/, (l, k) => tr(`${k} theme (click to switch)`)],
  [/^URL contains$/, null],
  [/^(.+) ([↓↑])$/, (l, x, a) => tr(x) + ' ' + a],
  [/^([\d,]+) impr\.$/, (l, n) => n + (l === 'ru' ? ' показов' : ' показів')],
  [/^pos\. (.+)$/, (l, n) => (l === 'ru' ? 'поз. ' : 'поз. ') + n],
  [/^vs (.+)$/, (l, x) => (l === 'ru' ? 'против ' : 'проти ') + x],
  [/^Open (.+)$/, (l, s) => (l === 'ru' ? 'Открыть ' : 'Відкрити ') + s],
  [/^Reconnect Google to inspect URLs: (.+)$/, (l, e) => (l === 'ru' ? 'Переподключите Google, чтобы проверять URL: ' : 'Перепідключіть Google, щоб перевіряти URL: ') + tr(e)],
  [/^Used today: ([\d,]+) of 2,000$/, (l, n) => l === 'ru' ? `Сегодня использовано: ${n} из 2 000` : `Сьогодні використано: ${n} з 2 000`],
  [/^Inspect ([\d,]+) URLs$/, (l, n) => (l === 'ru' ? 'Проверить ' : 'Перевірити ') + n + ' URL'],
  [/^([\d,]+) pages loaded, sorted by clicks$/, (l, n) => l === 'ru' ? `Загружено страниц: ${n}, по убыванию кликов` : `Завантажено сторінок: ${n}, за спаданням кліків`],
  [/^Rule for “(.+)” is not a valid regular expression$/, (l, n) => l === 'ru' ? `Правило для «${n}» — некорректное регулярное выражение` : `Правило для «${n}» — некоректний регулярний вираз`],
  [/^Not a valid regular expression: (.+)$/, (l, e) => (l === 'ru' ? 'Некорректное регулярное выражение: ' : 'Некоректний регулярний вираз: ') + e],
  [/^Showing only “(.+)”\. Clear it in Filters\.$/, (l, n) => l === 'ru' ? `Показано только «${n}». Сбросить можно в фильтрах.` : `Показано лише «${n}». Скинути можна у фільтрах.`],

  [/^Loading (\d+) of (\d+) sites…$/, (l, a, b) => l === 'ru' ? `Загружено ${a} из ${b} сайтов…` : `Завантажено ${a} з ${b} сайтів…`],
];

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
const SKIP = '[data-raw],script,style,textarea,code,td.k,.u,.dom,a.nm,input';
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
