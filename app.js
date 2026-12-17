const grid = document.querySelector('#bookGrid');
const loader = document.querySelector('#catalogLoader');
const search = document.querySelector('#searchInput');
const resultCount = document.querySelector('#resultCount');
const empty = document.querySelector('#emptyState');
const dialog = document.querySelector('#bookDialog');
const dialogContent = document.querySelector('#dialogContent');

const CACHE_KEY = 'rmn_library_books_v1';
const DEFAULT_EMPTY_MESSAGE = 'لم نجد كتاباً بهذه المواصفات. جرّب كلمة بحث أو تصنيفاً آخر.';
const SCRIPT_URL = (window.LIBRARY_CONFIG && window.LIBRARY_CONFIG.scriptUrl || '').trim();

let books = [];
let isLoading = false;

const escapeHtml = value => String(value ?? '').replace(/[&<>'"]/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#039;', '"': '&quot;'
}[character]));

// Arabic text normalization for flexible search (handles Hamzas, Ta-Marbuta, Diacritics)
function normalizeArabic(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // remove Arabic tashkeel / diacritics
    .replace(/[أإآٱ]/g, 'ا')              // normalize alifs
    .replace(/ة/g, 'ه')                    // normalize ta marbuta
    .replace(/ى/g, 'ي')                    // normalize alif maqsura
    .replace(/ـ/g, '')                     // remove tatweel
    .trim();
}

const cover = (book, large = false) => `<div class="book-cover cover-${book.id % 6} ${large ? 'large-cover' : ''}">
  <span class="cover-number">${String(book.id).padStart(2, '0')}</span>
  <span class="cover-title">${escapeHtml(book.title)}</span>
  <span class="cover-category">${escapeHtml(book.year || 'دون تاريخ')}</span>
  <span class="cover-decoration"></span>
</div>`;

function render() {
  const rawQuery = search.value.trim();
  const query = normalizeArabic(rawQuery);
  const visible = query
    ? books.filter(book => {
        const searchable = normalizeArabic(
          `${book.title} ${book.author} ${book.publisher} ${book.year} ${book.description}`
        );
        return searchable.includes(query);
      })
    : books;

  grid.innerHTML = visible.map((book, index) => `<button class="book-card" data-id="${book.id}" style="animation-delay:${Math.min(index * .025, .35)}s">
    <div class="cover-wrap">${cover(book)}</div>
    <h3 class="book-title" title="${escapeHtml(book.title)}">${escapeHtml(book.title)}</h3>
    <p class="book-author" title="${escapeHtml(book.author)}">${escapeHtml(book.author)}</p>
  </button>`).join('');

  if (isLoading && books.length === 0) {
    resultCount.textContent = 'جاري تحميل الكتب…';
    loader.hidden = false;
    empty.hidden = true;
    return;
  }

  loader.hidden = true;
  resultCount.textContent = `${visible.length} ${visible.length === 1 ? 'كتاب' : 'كتاباً'}`;
  empty.textContent = DEFAULT_EMPTY_MESSAGE;
  empty.hidden = visible.length > 0;
}

function showBook(id) {
  const book = books.find(item => item.id === Number(id));
  if (!book) return;
  dialogContent.innerHTML = `<div class="dialog-layout">
    <div class="dialog-cover">${cover(book, true)}</div>
    <div class="dialog-copy">
      <p class="eyebrow">بيانات الكتاب</p>
      <h2 id="dialogTitle">${escapeHtml(book.title)}</h2>
      <p class="dialog-author">${escapeHtml(book.author)}</p>
      <p class="dialog-description">${escapeHtml(book.description)}</p>
      <ul class="meta-list">
        <li><b>سنة النشر</b>${escapeHtml(book.year || 'غير مذكورة')}</li>
        <li><b>دار النشر</b>${escapeHtml(book.publisher || 'غير مذكورة')}</li>
      </ul>
    </div>
  </div>`;
  dialog.showModal();
}

function readCachedBooks() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeCachedBooks(items) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function normalizeBookList(items) {
  if (!Array.isArray(items)) return [];
  return items.map((item, index) => ({
    id: Number(item.id) || index + 1,
    title: String(item.title || '').trim(),
    author: String(item.author || '').trim(),
    year: String(item.year || '').trim(),
    publisher: String(item.publisher || '').trim(),
    description: String(item.description || '').trim(),
  })).filter(book => book.title || book.author || book.description);
}

function isConfiguredUrl(url) {
  return Boolean(url) && !url.includes('YOUR_GOOGLE_APPS_SCRIPT_WEB_APP_URL');
}

async function loadCatalog() {
  if (!isConfiguredUrl(SCRIPT_URL)) {
    resultCount.textContent = 'يلزم إعداد رابط قاعدة البيانات';
    empty.hidden = false;
    empty.textContent = 'يرجى إضافة رابط Google Apps Script في ملف config.js لعرض الكتب.';
    return;
  }

  isLoading = true;
  render();

  try {
    const separator = SCRIPT_URL.includes('?') ? '&' : '?';
    const requestUrl = `${SCRIPT_URL}${separator}t=${Date.now()}`;
    const response = await fetch(requestUrl);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const data = await response.json();
    if (data && data.ok === false) {
      throw new Error(data.error || 'Apps Script returned an error');
    }

    const rawBooks = Array.isArray(data) ? data : (data && Array.isArray(data.books) ? data.books : []);
    const normalized = normalizeBookList(rawBooks);

    books = normalized;
    writeCachedBooks(normalized);
    isLoading = false;
    render();
  } catch (error) {
    console.error('Failed to load catalog from Google Sheets:', error);
    isLoading = false;
    if (books.length === 0) {
      resultCount.textContent = 'تعذّر تحميل الفهرس';
      empty.hidden = false;
      empty.textContent = 'تعذّر تحميل بيانات الكتب من Google Sheets. تأكد من نشر Apps Script بصلاحية Anyone.';
    } else {
      render();
    }
  }
}

search.addEventListener('input', render);
grid.addEventListener('click', event => {
  const card = event.target.closest('.book-card');
  if (card) showBook(card.dataset.id);
});
dialog.addEventListener('click', event => {
  if (event.target === dialog || event.target.closest('.dialog-close')) dialog.close();
});

// Show cached books immediately if available, then refresh from Google Sheets
const cached = readCachedBooks();
if (cached.length > 0) {
  books = cached;
  render();
}

loadCatalog();
