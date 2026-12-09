// ==UserScript==
// @name         Кнопка "Смотреть сейчас" для кинопоиска
// @namespace    http://tampermonkey.net/
// @version      2026-12-10
// @description  Ищет фильм или сериал с Кинопоиска на Kinogo и Lordfilm через Google
// @author       @fresh-milkshake
// @match        https://www.kinopoisk.ru/*
// @match        https://www.google.com/search*
// @match        https://www.google.ru/search*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=kinopoisk.ru
// @grant        none
// @license      MIT
// ==/UserScript==

(function () {
    'use strict';

    const SEARCH_MARKER = 'kinopoisk_watch_provider';
    const SEARCH_TIMEOUT_MS = 10000;
    const WATCH_BUTTONS_SELECTOR = '[data-kinopoisk-watch-buttons]';
    const PROVIDERS = [
        {
            id: 'kinogo',
            label: 'Смотреть (Kinogo)',
            color: '#ff8000',
            textColor: '#ffffff',
        },
        {
            id: 'lordfilm',
            label: 'Lordfilm',
            color: '#242424',
            textColor: '#ffffff',
        },
    ];

    function isGoogleSearchPage() {
        return /^www\.google\.(com|ru)$/i.test(window.location.hostname)
            && window.location.pathname === '/search';
    }

    function isKinopoiskPage() {
        return window.location.hostname === 'www.kinopoisk.ru';
    }

    function getSelectedProvider() {
        const providerId = new URLSearchParams(window.location.search).get(SEARCH_MARKER);
        return PROVIDERS.find((provider) => provider.id === providerId) || null;
    }

    function extractDestinationUrl(href) {
        try {
            const url = new URL(href, window.location.origin);
            if (/^www\.google\.(com|ru)$/i.test(url.hostname) && url.pathname === '/url') {
                const destination = url.searchParams.get('url') || url.searchParams.get('q');
                return destination ? new URL(destination).href : null;
            }

            if (/^www\.google\.(com|ru)$/i.test(url.hostname)) {
                return null;
            }

            if (!['http:', 'https:'].includes(url.protocol)) {
                return null;
            }

            return url.href;
        } catch (_) {
            return null;
        }
    }

    function findFirstProviderResult(providerId) {
        const resultRoot = document.querySelector('#search');
        if (!resultRoot) return null;

        const resultLinks = Array.from(resultRoot.querySelectorAll('a[href]'))
            .filter((link) => link.querySelector('h3'));

        for (const link of resultLinks) {
            const destinationUrl = extractDestinationUrl(link.href);
            if (destinationUrl && destinationUrl.toLowerCase().includes(providerId)) {
                return destinationUrl;
            }
        }

        return null;
    }

    function redirectToFirstProviderResult() {
        const provider = getSelectedProvider();
        if (!provider) return;

        let redirected = false;
        let observer;

        const tryRedirect = () => {
            if (redirected) return;

            const destinationUrl = findFirstProviderResult(provider.id);
            if (!destinationUrl) return;

            redirected = true;
            if (observer) observer.disconnect();
            window.location.replace(destinationUrl);
        };

        observer = new MutationObserver(tryRedirect);
        observer.observe(document.documentElement, { childList: true, subtree: true });
        tryRedirect();

        window.setTimeout(() => observer.disconnect(), SEARCH_TIMEOUT_MS);
    }

    function getMovieHeading() {
        if (!/^\/(?:film|series)\/\d+\/?$/.test(window.location.pathname)) return null;
        return document.querySelector('main h1');
    }

    function getMovieTitle(heading) {
        return heading?.textContent.replace(/\s+/g, ' ').trim() || '';
    }

    function createPlayIcon() {
        const playIcon = document.createElement('span');
        playIcon.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
        playIcon.style.display = 'inline-flex';
        playIcon.style.alignItems = 'center';
        playIcon.style.marginRight = '0.5rem';
        return playIcon;
    }

    function buildGoogleSearchUrl(title, providerId) {
        const searchUrl = new URL('https://www.google.com/search');
        searchUrl.searchParams.set('q', `${title} ${providerId}`);
        searchUrl.searchParams.set(SEARCH_MARKER, providerId);
        return searchUrl.href;
    }

    function createWatchButton(provider) {
        const button = document.createElement('button');
        button.type = 'button';
        button.title = `Найти на ${provider.id}`;
        button.dataset.kinopoiskWatchProvider = provider.id;

        Object.assign(button.style, {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: provider.color,
            color: provider.textColor,
            border: 'none',
            borderRadius: '26px',
            minHeight: '52px',
            padding: '0 18px',
            font: 'inherit',
            fontWeight: '600',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
        });

        if (provider.id === 'kinogo') {
            button.appendChild(createPlayIcon());
        }

        const text = document.createElement('span');
        text.textContent = provider.label;
        button.appendChild(text);

        button.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();

            const title = getMovieTitle(getMovieHeading());
            if (!title) return;

            window.open(buildGoogleSearchUrl(title, provider.id), '_blank', 'noopener,noreferrer');
        });

        return button;
    }

    function createWatchButtons() {
        const group = document.createElement('div');
        group.dataset.kinopoiskWatchButtons = '';
        Object.assign(group.style, {
            display: 'flex',
            flexWrap: 'wrap',
            gap: '6px',
        });
        for (const provider of PROVIDERS) {
            group.appendChild(createWatchButton(provider));
        }
        return group;
    }

    function addWatchButtons() {
        const heading = getMovieHeading();
        const existingGroup = document.querySelector(WATCH_BUTTONS_SELECTOR);
        if (!getMovieTitle(heading)) {
            existingGroup?.remove();
            return;
        }

        const header = heading.closest('[class*="styles_header__"]');
        const actions = header?.querySelector('[class*="buttonsContainer__"]');
        const hasWatchLabel = Array.from(actions?.querySelectorAll('button, a, [role="button"]') ?? [])
            .some((element) => element.textContent.replace(/\s+/g, ' ').trim() === 'Буду смотреть');
        const inline = hasWatchLabel && !actions.querySelector('a[href*="/afisha/"]');
        const anchor = actions || heading;
        const currentGroup = inline ? actions.firstElementChild : anchor.nextElementSibling;
        if (existingGroup && existingGroup === currentGroup) return;

        const group = existingGroup || createWatchButtons();
        group.style.margin = inline ? '0 6px 0 0' : '8px 0';
        if (inline) {
            actions.prepend(group);
        } else {
            anchor.after(group);
        }
    }

    function observeKinopoiskPage() {
        const observer = new MutationObserver(addWatchButtons);
        observer.observe(document.body, { childList: true, subtree: true });
        addWatchButtons();
    }

    if (isGoogleSearchPage()) {
        redirectToFirstProviderResult();
    } else if (isKinopoiskPage()) {
        observeKinopoiskPage();
    }
})();
