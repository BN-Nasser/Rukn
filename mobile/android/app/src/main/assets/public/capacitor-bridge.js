/* رُكن — جسر الهاتف (Capacitor / WebView)
 *
 * يحاكي واجهة `window.altaqwaa` التي يوفّرها preload في نسخة سطح المكتب،
 * حتى يعمل بناء الويب نفسه داخل WebView دون تعديل ملفات التطبيق الأصلية.
 *
 * القاعدة: أي دالة لا يمكن تنفيذها على الهاتف بعد تُرجع وعداً مرفوضاً برسالة
 * عربية واضحة، أو قيمة فارغة آمنة، ولا ترمي خطأً متزامناً أبداً — لأن
 * التطبيق يستدعي الجسر في useEffect دون try/catch، والخطأ المتزامن يُسقط
 * الواجهة كلها.
 *
 * التخزين الدائم هنا هو localStorage (يعمل في WebView). البيانات الثابتة
 * تُجلب من ‎./data/*.json‎ المنسوخة داخل www.
 * لا يحتوي هذا الملف على أي نص سيرة — بيانات السيرة تأتي من ملف seer.json
 * كما في نسخة سطح المكتب.
 */

(function () {
    'use strict';
    if (typeof window === 'undefined' || window.altaqwaa) return;

    var VERSION = '1.1.14-mobile';
    var LS_SETTINGS = 'rukn:settings';
    var LS_BOOKMARKS = 'rukn:bookmarks';
    var LS_SEARCH_HISTORY = 'rukn:search-history';
    var LS_CUSTOM_CONTENT = 'rukn:custom-content';
    var LS_HIDDEN = 'rukn:hidden';
    var LS_READER_STATE = 'rukn:reader-state';
    var LS_COURSES_USER = 'rukn:courses-user';
    var LS_COURSES_PROGRESS = 'rukn:courses-progress';
    var LS_USER_BOOKS = 'rukn:user-books';

    function lsGet(key, fallback) {
        try {
            var v = localStorage.getItem(key);
            return v == null ? fallback : JSON.parse(v);
        } catch (_) {
            return fallback;
        }
    }
    function lsSet(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* مساحة ممتلئة */ }
    }
    function notYet(what) {
        return Promise.reject(new Error('غير متاح بعد في نسخة الهاتف: ' + what));
    }
    function noopUnsub() { return function () {}; }
    function pad2(n) { return String(n).padStart(2, '0'); }
    /* أرقام Intl العربية مشرقية (٢٠) — حوّلها إلى أرقام لاتينية قبل parseInt. */
    function latinDigits(s) {
        return String(s || '').replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); })
            .replace(/[۰-۹]/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'.indexOf(d); });
    }

    /* ---------- الإعدادات (localStorage) ---------- */
    var DEFAULT_SETTINGS = {
        theme_name: 'gold-dark',
        dark_mode: true,
        font_family_ui: 'Vazirmatn',
        font_family_content: 'Quran Uthmani',
    };
    function getSettings() {
        var s = lsGet(LS_SETTINGS, {});
        var out = {};
        for (var k in DEFAULT_SETTINGS) out[k] = DEFAULT_SETTINGS[k];
        for (var k2 in s) out[k2] = s[k2];
        return out;
    }
    /* طبّق السمة قبل أول رسم، كما يفعل preload على سطح المكتب. */
    try { document.documentElement.dataset.theme = getSettings().theme_name || 'gold-dark'; } catch (_) {}

    /* ---------- البيانات الثابتة ---------- */
    var DATASETS = ['quran', 'azkar', 'hisnmuslim', 'mp3quran', 'tafseerMouaser', 'radio', 'geo', 'albitaqat_quran', 'seer', 'books', 'courses'];
    var FILE_MAP = { albitaqat_quran: 'albitaqat_quran/quran_cards.json' };
    var dataCache = {};
    function fetchData(name) {
        if (DATASETS.indexOf(name) === -1) return Promise.reject(new Error('مجموعة بيانات غير معروفة: ' + name));
        if (dataCache[name]) return Promise.resolve(dataCache[name]);
        var rel = FILE_MAP[name] || (name + '.json');
        return fetch('./data/' + rel).then(function (res) {
            if (!res.ok) throw new Error('تعذر تحميل البيانات: ' + name);
            return res.text();
        }).then(function (text) {
            var data = JSON.parse(text.replace(/^\uFEFF/, ''));
            dataCache[name] = data;
            return data;
        });
    }

    /* ---------- التقويم: ميلادي + هجري عبر Intl (متوفر في WebView) ---------- */
    var WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    var HI_MONTHS = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'];
    function todayCalendar() {
        var now = new Date();
        var gregorian = now.getFullYear() + '/' + pad2(now.getMonth() + 1) + '/' + pad2(now.getDate());
        var hijri = '';
        var hijriShort = '';
        try {
            var parts = null;
            try {
                parts = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric', year: 'numeric' }).formatToParts(now);
            } catch (_) {
                parts = new Intl.DateTimeFormat('ar-SA-u-ca-islamic', { day: 'numeric', month: 'numeric', year: 'numeric' }).formatToParts(now);
            }
            var d = '', m = '', y = '';
            for (var i = 0; i < parts.length; i++) {
                if (parts[i].type === 'day') d = parts[i].value;
                if (parts[i].type === 'month') m = parts[i].value;
                if (parts[i].type === 'year') y = parts[i].value;
            }
            var mi = parseInt(latinDigits(m), 10);
            if (d && mi >= 1 && mi <= 12 && y) {
                hijri = Number(latinDigits(d)) + ' ' + HI_MONTHS[mi - 1] + ' ' + Number(latinDigits(y));
                hijriShort = Number(latinDigits(y)) + '/' + mi + '/' + Number(latinDigits(d));
            }
        } catch (_) { /* يبقى التاريخ الهجري فارغاً */ }
        return { gregorian: gregorian, weekday: WEEKDAYS[now.getDay()], hijri: hijri, hijriShort: hijriShort };
    }

    /* ---------- أدوات مساعدة للمحتوى المخصص والإخفاء وحالة القارئ ---------- */
    function listStore(key) {
        var v = lsGet(key, []);
        return Array.isArray(v) ? v : [];
    }
    function newId(prefix) {
        return prefix + '-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e6).toString(36);
    }

    window.altaqwaa = {
        app: {
            version: function () { return Promise.resolve(VERSION); },
            path: function () { return Promise.resolve(''); },
        },
        version: function () { return Promise.resolve(VERSION); },
        appPath: function () { return Promise.resolve(''); },

        /* بحث — المكتبة الكاملة (508MB) غير مضمّنة في الهاتف بعد،
         * فيُرجع نتيجة فارغة بدلاً من كسر صفحة البحث. */
        search: function () { return Promise.resolve({ results: [], total: 0 }); },
        searchHistory: function () { return Promise.resolve(listStore(LS_SEARCH_HISTORY)); },
        clearSearchHistory: function () { lsSet(LS_SEARCH_HISTORY, []); return Promise.resolve([]); },

        /* المكتبة — غير مضمّنة بعد (تحتاج تنزيلاً عند الطلب أو خادم بحث). */
        library: {
            status: function () { return Promise.resolve({ ready: false, count: 0, reason: 'mobile-not-bundled' }); },
            item: function () { return Promise.resolve(null); },
            list: function () { return Promise.resolve({ items: [], total: 0 }); },
            all: function () { return Promise.resolve([]); },
            categories: function () { return Promise.resolve([]); },
            authors: function () { return Promise.resolve([]); },
            related: function () { return Promise.resolve([]); },
        },

        bookmarks: {
            toggle: function (id) {
                var ids = listStore(LS_BOOKMARKS);
                var i = ids.indexOf(String(id));
                var nowOn;
                if (i === -1) { ids.push(String(id)); nowOn = true; }
                else { ids.splice(i, 1); nowOn = false; }
                lsSet(LS_BOOKMARKS, ids);
                return Promise.resolve(nowOn);
            },
            get: function () { return Promise.resolve(listStore(LS_BOOKMARKS)); },
            list: function () { return Promise.resolve(listStore(LS_BOOKMARKS)); },
        },

        quiz: {
            topics: function () { return Promise.resolve([]); },
            questions: function () { return Promise.resolve([]); },
            save: function () { return Promise.resolve({ ok: true }); },
        },

        settings: {
            get: function () { return Promise.resolve(getSettings()); },
            set: function (key, value) {
                var s = getSettings();
                s[key] = value;
                lsSet(LS_SETTINGS, s);
                return Promise.resolve(s);
            },
            reset: function () {
                lsSet(LS_SETTINGS, DEFAULT_SETTINGS);
                return Promise.resolve(getSettings());
            },
        },

        data: fetchData,
        calendar: function () { return Promise.resolve(todayCalendar()); },
        /* مواقيت الصلاة: تحتاج حساباً فلكياً (مكتبة adhan) + موقع الجهاز.
         * تُرجع null فيتهيأ التطبيق لحالة «لا بيانات» دون كسر الصفحة. */
        prayer: function () { return Promise.resolve(null); },
        network: function () {
            return Promise.resolve({ online: navigator.onLine, mode: navigator.onLine ? 'quick' : 'offline' });
        },

        /* الصوت: البث من خوادم mp3quran يعمل عبر الإنترنت.
         * التنزيل المحلي غير متاح بعد (يحتاج Capacitor Filesystem). */
        audio: {
            resolve: function (opts) {
                opts = opts || {};
                var reciter = opts.reciter || {};
                var surah = Number(opts.surah) || 0;
                var server = reciter.Server || reciter.server || null;
                var build = function (srv) {
                    return { url: String(srv).replace(/\/$/, '') + '/' + String(surah).padStart(3, '0') + '.mp3', source: 'remote', remote: true };
                };
                if (server) return Promise.resolve(build(server));
                return fetchData('mp3quran').then(function (list) {
                    var found = null;
                    for (var i = 0; i < list.length; i++) {
                        if (Number(list[i].id) === Number(reciter.id)) { found = list[i]; break; }
                    }
                    if (!found || !found.Server) return { url: null, source: 'remote' };
                    return build(found.Server);
                });
            },
            local: function () { return Promise.resolve({ exists: false, url: null }); },
            download: function () { return notYet('تنزيل الصوت'); },
            onProgress: noopUnsub,
            localList: function () { return Promise.resolve({ files: [] }); },
            remove: function () { return Promise.resolve({ ok: true }); },
        },

        /* أزرار النافذة — لا معنى لها على الهاتف. */
        win: {
            minimize: function () { return Promise.resolve(null); },
            toggleMaximize: function () { return Promise.resolve(null); },
            close: function () { return Promise.resolve(null); },
            theme: function () { return Promise.resolve(null); },
            setFullscreen: function (on) {
                try {
                    if (on) { if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () {}); }
                    else if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
                } catch (_) {}
                return Promise.resolve(null);
            },
            toggleFullscreen: function () {
                try {
                    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
                    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () {});
                } catch (_) {}
                return Promise.resolve(null);
            },
            isFullscreen: function () { return Promise.resolve(!!document.fullscreenElement); },
            onFullscreenChange: function (cb) {
                var handler = function () { try { cb(!!document.fullscreenElement); } catch (_) {} };
                document.addEventListener('fullscreenchange', handler);
                return function () { document.removeEventListener('fullscreenchange', handler); };
            },
        },

        notify: { on: noopUnsub, test: function () { return Promise.resolve(null); } },

        customContent: {
            list: function () { return Promise.resolve(listStore(LS_CUSTOM_CONTENT)); },
            add: function (item) {
                var items = listStore(LS_CUSTOM_CONTENT);
                var it = Object.assign({}, item, { id: newId('custom') });
                items.push(it);
                lsSet(LS_CUSTOM_CONTENT, items);
                return Promise.resolve(it);
            },
            update: function (id, patch) {
                var items = listStore(LS_CUSTOM_CONTENT);
                var found = null;
                for (var i = 0; i < items.length; i++) {
                    if (String(items[i].id) === String(id)) { items[i] = Object.assign({}, items[i], patch); found = items[i]; }
                }
                lsSet(LS_CUSTOM_CONTENT, items);
                return Promise.resolve(found);
            },
            remove: function (id) {
                var items = listStore(LS_CUSTOM_CONTENT).filter(function (x) { return String(x.id) !== String(id); });
                lsSet(LS_CUSTOM_CONTENT, items);
                return Promise.resolve({ ok: true });
            },
        },

        popup: { test: function () { return Promise.resolve(null); } },

        books: {
            pickPdf: function () { return notYet('اختيار ملف PDF'); },
            pickCover: function () { return notYet('اختيار غلاف'); },
            add: function (input) {
                var items = listStore(LS_USER_BOOKS);
                var it = Object.assign({}, input, { id: newId('book') });
                items.push(it);
                lsSet(LS_USER_BOOKS, items);
                return Promise.resolve(it);
            },
            download: function () { return notYet('تنزيل الكتب'); },
            downloadMany: function () { return notYet('تنزيل الكتب'); },
            seed: function () { return Promise.resolve({ ok: true, seeded: false }); },
            state: function () { return Promise.resolve({ seeded: false, downloads: {}, totalBytes: 0 }); },
            exportShare: function () { return notYet('مشاركة الكتب'); },
            onDownloadProgress: noopUnsub,
        },

        hidden: {
            get: function () { return Promise.resolve(lsGet(LS_HIDDEN, { books: [], bookFolders: [], courses: [] })); },
            hide: function (scope, key) {
                var h = lsGet(LS_HIDDEN, { books: [], bookFolders: [], courses: [] });
                if (!Array.isArray(h[scope])) h[scope] = [];
                if (h[scope].indexOf(String(key)) === -1) h[scope].push(String(key));
                lsSet(LS_HIDDEN, h);
                return Promise.resolve(h);
            },
            unhide: function (scope, key) {
                var h = lsGet(LS_HIDDEN, { books: [], bookFolders: [], courses: [] });
                if (Array.isArray(h[scope])) h[scope] = h[scope].filter(function (x) { return String(x) !== String(key); });
                lsSet(LS_HIDDEN, h);
                return Promise.resolve(h);
            },
        },

        courses: {
            ytdlpStatus: function () { return Promise.resolve({ available: false }); },
            stream: function () { return notYet('تشغيل الدورات'); },
            verifyPlaylist: function () { return Promise.resolve({ ok: false, reason: 'mobile' }); },
            state: function () { return Promise.resolve({ local: {}, bytes: 0 }); },
            download: function () { return notYet('تنزيل الدورات'); },
            downloadMany: function () { return notYet('تنزيل الدورات'); },
            userGet: function () { return Promise.resolve(lsGet(LS_COURSES_USER, { people: [] })); },
            userAddPerson: function (opts) {
                var u = lsGet(LS_COURSES_USER, { people: [] });
                var p = Object.assign({}, opts, { id: newId('person') });
                u.people.push(p);
                lsSet(LS_COURSES_USER, u);
                return Promise.resolve(p);
            },
            userAddCourse: function (opts) {
                var u = lsGet(LS_COURSES_USER, { people: [] });
                var c = Object.assign({}, opts, { id: newId('course') });
                for (var i = 0; i < u.people.length; i++) {
                    if (String(u.people[i].id) === String(opts.personId)) {
                        if (!Array.isArray(u.people[i].courses)) u.people[i].courses = [];
                        u.people[i].courses.push(c);
                    }
                }
                lsSet(LS_COURSES_USER, u);
                return Promise.resolve(c);
            },
            progressGet: function () { return Promise.resolve(lsGet(LS_COURSES_PROGRESS, { watched: {} })); },
            progressSet: function (key, watched) {
                var p = lsGet(LS_COURSES_PROGRESS, { watched: {} });
                if (!p.watched) p.watched = {};
                p.watched[String(key)] = !!watched;
                lsSet(LS_COURSES_PROGRESS, p);
                return Promise.resolve(p);
            },
            audioState: function () { return Promise.resolve(null); },
            onAudioControl: noopUnsub,
            onDownloadProgress: noopUnsub,
        },

        readerState: {
            get: function (docId) {
                var all = lsGet(LS_READER_STATE, {});
                return Promise.resolve(all[String(docId)] || { page: 1, bookmark: null, highlights: [] });
            },
            setPage: function (docId, page) {
                var all = lsGet(LS_READER_STATE, {});
                if (!all[String(docId)]) all[String(docId)] = { page: 1, bookmark: null, highlights: [] };
                all[String(docId)].page = page;
                lsSet(LS_READER_STATE, all);
                return Promise.resolve(all[String(docId)]);
            },
            setBookmark: function (docId, page) {
                var all = lsGet(LS_READER_STATE, {});
                if (!all[String(docId)]) all[String(docId)] = { page: 1, bookmark: null, highlights: [] };
                all[String(docId)].bookmark = page;
                lsSet(LS_READER_STATE, all);
                return Promise.resolve(all[String(docId)]);
            },
            addHighlight: function (docId, highlight) {
                var all = lsGet(LS_READER_STATE, {});
                if (!all[String(docId)]) all[String(docId)] = { page: 1, bookmark: null, highlights: [] };
                if (!Array.isArray(all[String(docId)].highlights)) all[String(docId)].highlights = [];
                var h = Object.assign({}, highlight, { id: newId('hl') });
                all[String(docId)].highlights.push(h);
                lsSet(LS_READER_STATE, all);
                return Promise.resolve(h);
            },
            removeHighlight: function (docId, highlightId) {
                var all = lsGet(LS_READER_STATE, {});
                if (all[String(docId)] && Array.isArray(all[String(docId)].highlights)) {
                    all[String(docId)].highlights = all[String(docId)].highlights.filter(function (x) { return String(x.id) !== String(highlightId); });
                }
                lsSet(LS_READER_STATE, all);
                return Promise.resolve({ ok: true });
            },
        },

        navigate: { on: noopUnsub },

        athan: {
            list: function () { return Promise.resolve([]); },
            import: function () { return notYet('استيراد صوت أذان'); },
            remove: function () { return Promise.resolve({ ok: true }); },
        },

        updates: {
            check: function () { return Promise.resolve(null); },
            dismiss: function () { return Promise.resolve(null); },
            onAvailable: noopUnsub,
        },

        widget: {
            open: function () { return Promise.resolve(null); },
            close: function () { return Promise.resolve(null); },
        },

        /* الموقع الرسمي (1.1.13) — على الهاتف يُفتح في المتصفح. */
        website: {
            open: function (url) {
                try { window.open(String(url || 'https://rukn-monasser.vercel.app/'), '_blank', 'noopener'); } catch (_) {}
                return Promise.resolve(null);
            },
            repair: function () { return Promise.resolve(null); },
        },

        system: { openLocationSettings: function () { return Promise.resolve(null); } },

        copyText: function (text) {
            var done = function (ok) { return Promise.resolve(ok); };
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    return navigator.clipboard.writeText(String(text)).then(function () { return true; }).catch(function () { return false; });
                }
            } catch (_) {}
            try {
                var ta = document.createElement('textarea');
                ta.value = String(text);
                document.body.appendChild(ta);
                ta.select();
                var ok = document.execCommand('copy');
                document.body.removeChild(ta);
                return done(!!ok);
            } catch (_) { return done(false); }
        },
        openExternal: function (url) {
            try { window.open(String(url), '_blank', 'noopener'); } catch (_) {}
            return Promise.resolve(null);
        },
        downloadFile: function () { return notYet('تنزيل الملفات'); },
        openFile: function () { return notYet('فتح الملفات'); },
        saveFileDialog: function () { return notYet('حفظ الملفات'); },
    };

    /* للتشخيص من وحدة تحكم WebView: ما يعمل وما لا يعمل بعد. */
    window.__ruknMobileBridge = {
        version: VERSION,
        works: ['settings', 'data (11 JSON)', 'calendar (Intl Hijri)', 'bookmarks', 'customContent', 'hidden', 'readerState', 'courses progress/user', 'audio streaming (mp3quran)', 'copyText', 'openExternal', 'fullscreen (CSS)'],
        notYet: ['prayer times (needs adhan calc + location)', 'library search (508MB, on-demand)', 'audio/book/course downloads (needs Filesystem)', 'courses streaming (yt-dlp is desktop-only)', 'adhan sounds list', 'notifications when closed', 'updates'],
    };
})();
