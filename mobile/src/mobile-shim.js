/* ============================================================================
 * Rukn — mobile shim (Capacitor) — v1.1.16
 * ----------------------------------------------------------------------------
 * Runs BEFORE the React bundle. Adapts the desktop renderer to a phone
 * without touching any renderer file:
 *   1. fetch() wrapper: resolves altaqwaa:// URLs to real WebView URLs.
 *   2. MutationObserver: rewrites altaqwaa:// src/href attributes.
 *   3. Bottom navigation built from the sidebar links + sidebar as a drawer.
 *   4. window.open → Capacitor Browser (http(s) must not navigate the app).
 *   5. #/prayer-widget → #/prayer redirect.
 * Everything is defensive: the shim never throws.
 * ========================================================================== */
(function () {
    'use strict';

    if (typeof window === 'undefined') return;
    window.__ruknMobile = true;

    function resolveUrl(url) {
        try {
            if (typeof window.__ruknMobileResolve === 'function') {
                return window.__ruknMobileResolve(url);
            }
        } catch (_) {}
        return url;
    }
    function needsDataDir(url) {
        return typeof url === 'string' && url.indexOf('altaqwaa://') === 0 &&
            (/^altaqwaa:\/\/(books|courses-dl|athan)\//.test(url));
    }
    async function resolveUrlAsync(url) {
        if (needsDataDir(url)) {
            var ready = false;
            try {
                ready = window.__ruknMobileBridge && window.__ruknMobileBridge.dataDirReady
                    ? window.__ruknMobileBridge.dataDirReady() : false;
            } catch (_) {}
            if (!ready && typeof window.__ruknMobileWhenDataDir === 'function') {
                try { await window.__ruknMobileWhenDataDir(); } catch (_) {}
            }
        }
        return resolveUrl(url);
    }

    /* ------------------------------------------------------------------ */
    /* 1. fetch() wrapper                                                   */
    /* ------------------------------------------------------------------ */

    try {
        var nativeFetch = window.fetch.bind(window);
        window.fetch = function (input, init) {
            try {
                var url = typeof input === 'string' ? input : (input && input.url) || '';
                if (typeof url === 'string' && url.indexOf('altaqwaa://') === 0) {
                    return resolveUrlAsync(url).then(function (resolved) {
                        if (!resolved || resolved === url) return nativeFetch(input, init);
                        if (typeof input === 'string') return nativeFetch(resolved, init);
                        return nativeFetch(new Request(resolved, input), init);
                    });
                }
            } catch (_) {}
            return nativeFetch(input, init);
        };
    } catch (_) {}

    /* ------------------------------------------------------------------ */
    /* 2. attribute rewriter (img / audio / video / source / iframe / a)   */
    /* ------------------------------------------------------------------ */

    var PENDING_ATTR = 'data-rukn-pending';

    function rewriteAttr(el, attr) {
        try {
            var val = el.getAttribute(attr);
            if (!val || val.indexOf('altaqwaa://') !== 0) return;
            var resolved = resolveUrl(val);
            if (!resolved || resolved === val) {
                el.setAttribute(PENDING_ATTR, '1');
                return;
            }
            el.removeAttribute(PENDING_ATTR);
            el.setAttribute(attr, resolved);
        } catch (_) {}
    }
    function rewriteSrcset(el) {
        try {
            var val = el.getAttribute('srcset');
            if (!val || val.indexOf('altaqwaa://') < 0) return;
            var parts = val.split(',').map(function (piece) {
                var trimmed = piece.trim();
                var space = trimmed.lastIndexOf(' ');
                var u = space > 0 ? trimmed.slice(0, space) : trimmed;
                var desc = space > 0 ? trimmed.slice(space) : '';
                var resolved = resolveUrl(u);
                if (!resolved || resolved === u) { el.setAttribute(PENDING_ATTR, '1'); return piece; }
                return resolved + desc;
            });
            el.removeAttribute(PENDING_ATTR);
            el.setAttribute('srcset', parts.join(', '));
        } catch (_) {}
    }
    function rewriteElement(el) {
        if (!el || el.nodeType !== 1) return;
        var tag = (el.tagName || '').toLowerCase();
        if (tag === 'img' || tag === 'audio' || tag === 'video' || tag === 'source' || tag === 'iframe') {
            rewriteAttr(el, 'src');
            rewriteSrcset(el);
        }
        if (tag === 'a') rewriteAttr(el, 'href');
        if (tag === 'img' || tag === 'video') rewriteAttr(el, 'poster');
    }
    function rewriteTree(root) {
        try {
            rewriteElement(root);
            var all = root.querySelectorAll
                ? root.querySelectorAll('img,audio,video,source,iframe,a,img[poster],video[poster]')
                : [];
            for (var i = 0; i < all.length; i++) rewriteElement(all[i]);
        } catch (_) {}
    }
    function retryPending() {
        try {
            var pending = document.querySelectorAll('[' + PENDING_ATTR + ']');
            for (var i = 0; i < pending.length; i++) rewriteElement(pending[i]);
        } catch (_) {}
    }

    var observer = null;
    function startObserver() {
        try {
            if (!('MutationObserver' in window) || !document.body) return;
            if (observer) return;
            observer = new MutationObserver(function (mutations) {
                for (var i = 0; i < mutations.length; i++) {
                    var m = mutations[i];
                    if (m.type === 'attributes') {
                        rewriteElement(m.target);
                    } else if (m.type === 'childList') {
                        for (var j = 0; j < m.addedNodes.length; j++) {
                            rewriteTree(m.addedNodes[j]);
                        }
                    }
                }
            });
            observer.observe(document.body, {
                childList: true, subtree: true, attributes: true,
                attributeFilter: ['src', 'href', 'srcset', 'poster'],
            });
            rewriteTree(document.body);
        } catch (_) {}
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', startObserver);
    } else {
        startObserver();
    }
    window.addEventListener('rukn:mobile-ready', retryPending);

    // Clicking a link that points at a local file (PDF/ePub) opens it with
    // the system share sheet instead of navigating the WebView away.
    document.addEventListener('click', function (ev) {
        try {
            var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
            if (!a) return;
            var href = a.getAttribute('href') || '';
            if (href.indexOf('_capacitor_file_') < 0) return;
            ev.preventDefault();
            ev.stopPropagation();
            var share = window.Capacitor && window.Capacitor.Plugins
                ? window.Capacitor.Plugins.Share : null;
            if (share && share.share) {
                share.share({ url: href, dialogTitle: 'فتح الملف' }).catch(function () {});
            }
        } catch (_) {}
    }, true);

    /* ------------------------------------------------------------------ */
    /* 3. bottom navigation + sidebar drawer                                */
    /* ------------------------------------------------------------------ */

    var PRIMARY = [
        { hash: '#/', label: 'الرئيسية', fallbackIcon: 'home' },
        { hash: '#/quran', label: 'القرآن', fallbackIcon: 'book' },
        { hash: '#/adhkar', label: 'الأذكار', fallbackIcon: 'sparkles' },
        { hash: '#/prayer', label: 'الصلاة', fallbackIcon: 'clock' },
        { hash: '#/books', label: 'المكتبة', fallbackIcon: 'library' },
    ];
    var FALLBACK_ICONS = {
        home: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>',
        book: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
        sparkles: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.8L20 10l-6.1 1.2L12 17l-1.9-5.8L4 10l6.1-1.2z"/><path d="M19 15l.9 2.6L22.5 18.5l-2.6.9L19 22l-.9-2.6-2.6-.9 2.6-.9z"/></svg>',
        clock: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
        library: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M9 7h7"/></svg>',
        menu: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/></svg>',
    };

    function drawerOpen() {
        return document.documentElement.classList.contains('rukn-drawer-open');
    }
    function closeDrawer() {
        document.documentElement.classList.remove('rukn-drawer-open');
    }
    function openDrawer() {
        document.documentElement.classList.add('rukn-drawer-open');
    }
    window.__ruknMobileDrawerOpen = drawerOpen;
    window.__ruknMobileCloseDrawer = closeDrawer;

    function sidebarLinkFor(hash) {
        try {
            var links = document.querySelectorAll('.sidebar .nav-item');
            for (var i = 0; i < links.length; i++) {
                var el = links[i];
                var href = el.getAttribute('href') || '';
                if (href === hash || href === hash + '/') return el;
                // Buttons without href use data-route or onclick navigation.
                var text = (el.textContent || '').trim();
                if (!href && text) {
                    // Match by label below (handled by the caller).
                }
            }
        } catch (_) {}
        return null;
    }
    function navIconFor(hash, label, fallbackIcon) {
        var link = sidebarLinkFor(hash);
        if (link) {
            var svg = link.querySelector('svg');
            if (svg) {
                var clone = svg.cloneNode(true);
                clone.removeAttribute('width');
                clone.removeAttribute('height');
                return clone.outerHTML;
            }
        }
        return FALLBACK_ICONS[fallbackIcon] || FALLBACK_ICONS.home;
    }
    function currentRoute() {
        var hash = (window.location.hash || '#/').replace(/^#/, '');
        if (!hash || hash === '/') return '#/';
        var seg = hash.split('/')[1] || '';
        return '#/' + seg;
    }
    function buildBottomNav() {
        try {
            if (document.querySelector('.rukn-bottom-nav')) return true;
            var sidebar = document.querySelector('.sidebar');
            if (!sidebar) return false;
            var nav = document.createElement('nav');
            nav.className = 'rukn-bottom-nav';
            nav.setAttribute('aria-label', 'التنقل الرئيسي');
            PRIMARY.forEach(function (item) {
                var btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'rukn-bottom-nav-item';
                btn.dataset.route = item.hash;
                btn.innerHTML = '<span class="rukn-bottom-nav-icon">' +
                    navIconFor(item.hash, item.label, item.fallbackIcon) + '</span>' +
                    '<span class="rukn-bottom-nav-label">' + item.label + '</span>';
                btn.addEventListener('click', function () {
                    closeDrawer();
                    if (window.location.hash !== item.hash) window.location.hash = item.hash;
                });
                nav.appendChild(btn);
            });
            var menuBtn = document.createElement('button');
            menuBtn.type = 'button';
            menuBtn.className = 'rukn-bottom-nav-item rukn-bottom-nav-menu';
            menuBtn.innerHTML = '<span class="rukn-bottom-nav-icon">' + FALLBACK_ICONS.menu + '</span>' +
                '<span class="rukn-bottom-nav-label">القائمة</span>';
            menuBtn.addEventListener('click', function () {
                if (drawerOpen()) closeDrawer(); else openDrawer();
            });
            nav.appendChild(menuBtn);
            document.body.appendChild(nav);
            // Backdrop for the drawer.
            var backdrop = document.createElement('div');
            backdrop.className = 'rukn-drawer-backdrop';
            backdrop.addEventListener('click', closeDrawer);
            document.body.appendChild(backdrop);
            // Navigating from inside the drawer closes it.
            sidebar.addEventListener('click', function (ev) {
                if (ev.target && ev.target.closest && ev.target.closest('.nav-item')) {
                    closeDrawer();
                }
            });
            updateActiveNav();
            return true;
        } catch (_) { return false; }
    }
    function updateActiveNav() {
        try {
            var route = currentRoute();
            var items = document.querySelectorAll('.rukn-bottom-nav-item[data-route]');
            for (var i = 0; i < items.length; i++) {
                var el = items[i];
                el.classList.toggle('active', el.dataset.route === route);
            }
        } catch (_) {}
    }
    window.addEventListener('hashchange', updateActiveNav);

    var navTries = 0;
    var navTimer = setInterval(function () {
        navTries += 1;
        if (buildBottomNav() || navTries > 60) clearInterval(navTimer);
    }, 500);

    /* ------------------------------------------------------------------ */
    /* 4. window.open → Capacitor Browser for http(s)                       */
    /* ------------------------------------------------------------------ */

    try {
        var nativeOpen = window.open.bind(window);
        window.open = function (url, target, features) {
            try {
                var s = typeof url === 'string' ? url.trim() : '';
                if (s && /^https?:\/\//i.test(s) &&
                    window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Browser) {
                    window.Capacitor.Plugins.Browser.open({ url: s }).catch(function () {});
                    return null;
                }
            } catch (_) {}
            return nativeOpen(url, target, features);
        };
    } catch (_) {}

    /* ------------------------------------------------------------------ */
    /* 5. prayer widget route → prayer page                                 */
    /* ------------------------------------------------------------------ */

    function redirectWidgetRoute() {
        try {
            var hash = window.location.hash || '';
            if (hash.indexOf('#/prayer-widget') === 0) window.location.hash = '#/prayer';
        } catch (_) {}
    }
    redirectWidgetRoute();
    window.addEventListener('hashchange', redirectWidgetRoute);
})();
