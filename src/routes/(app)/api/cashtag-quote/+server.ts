import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

const CRYPTO_SYMBOLS = new Set([
    'BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'ADA', 'DOT', 'LINK', 'AVAX', 'MATIC',
    'LTC', 'UNI', 'SHIB', 'ATOM', 'FIL', 'APT', 'ARB', 'OP', 'SUI', 'NEAR',
    'BNB', 'TRX', 'TON', 'PEPE', 'WIF', 'BONK', 'XNO',
]);

const CRYPTO_NAMES: Record<string, string> = {
    BTC: 'Bitcoin', ETH: 'Ethereum', SOL: 'Solana', XRP: 'XRP', DOGE: 'Dogecoin',
    ADA: 'Cardano', DOT: 'Polkadot', LINK: 'Chainlink', AVAX: 'Avalanche', MATIC: 'Polygon',
    LTC: 'Litecoin', UNI: 'Uniswap', SHIB: 'Shiba Inu', ATOM: 'Cosmos', FIL: 'Filecoin',
    APT: 'Aptos', ARB: 'Arbitrum', OP: 'Optimism', SUI: 'Sui', NEAR: 'NEAR Protocol',
    BNB: 'BNB', TRX: 'TRON', TON: 'Toncoin', PEPE: 'Pepe', WIF: 'dogwifhat', BONK: 'Bonk',
    XNO: 'Nano',
};

interface CacheEntry {
    data: unknown;
    timestamp: number;
}

const cache = new Map<string, CacheEntry>();
const CACHE_TTL = 15 * 60 * 1000;

function getCached(key: string): unknown | null {
    const entry = cache.get(key);
    if (!entry) return null;
    if (Date.now() - entry.timestamp > CACHE_TTL) {
        cache.delete(key);
        return null;
    }
    return entry.data;
}

function setCache(key: string, data: unknown): void {
    cache.set(key, { data, timestamp: Date.now() });
}

async function fetchJapaneseStockFinnhub(code: string, apiKey: string) {
    const finnhubSymbol = `${code}.T`;
    const [quoteRes, profileRes] = await Promise.all([
        fetch(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(finnhubSymbol)}&token=${apiKey}`),
        fetch(`https://finnhub.io/api/v1/stock/profile2?symbol=${encodeURIComponent(finnhubSymbol)}&token=${apiKey}`),
    ]);

    if (!quoteRes.ok || !profileRes.ok) return null;

    const [quote, profile] = await Promise.all([quoteRes.json(), profileRes.json()]);

    if (!quote.c || quote.c === 0) return null;

    return {
        symbol: code,
        name: profile.name || code,
        logo: profile.logo || '',
        industry: profile.finnhubIndustry || '',
        price: quote.c,
        change: quote.d ?? 0,
        changePercent: quote.dp ?? 0,
        currency: profile.currency || 'JPY',
        isCrypto: false,
        isJapanese: true,
    };
}

async function fetchYahoo(
    yahooSymbol: string,
    displaySymbol: string,
    options: { isCrypto?: boolean; isJapanese?: boolean } = {},
) {
    const res = await fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?range=1d&interval=1d`,
        { headers: { 'User-Agent': 'Mozilla/5.0' } },
    );

    if (!res.ok) return null;

    const body = await res.json();
    const meta = body?.chart?.result?.[0]?.meta;

    if (!meta?.regularMarketPrice) return null;

    const price = meta.regularMarketPrice;
    const previousClose = meta.chartPreviousClose ?? meta.previousClose ?? 0;
    const change = previousClose ? price - previousClose : 0;
    const changePercent = previousClose ? (change / previousClose) * 100 : 0;

    return {
        symbol: displaySymbol,
        name: meta.shortName || meta.longName || displaySymbol,
        logo: '',
        industry: options.isCrypto ? 'Cryptocurrency' : '',
        price,
        change,
        changePercent,
        currency: meta.currency || 'USD',
        isCrypto: options.isCrypto ?? false,
        isJapanese: options.isJapanese ?? false,
    };
}

export const GET: RequestHandler = async ({ url, request }) => {
    const symbol = url.searchParams.get('symbol');
    const market = url.searchParams.get('market');
    const isJapanese = market === 'jp';
    const finnhubApiKey = request.headers.get('X-Finnhub-Token') || '';

    if (isJapanese) {
        if (!symbol || !/^\d{4,5}$/.test(symbol)) {
            return json({ error: 'Invalid Japanese stock code' }, { status: 400 });
        }

        const cacheKey = `JP:${symbol}`;
        const cached = getCached(cacheKey);
        if (cached) {
            return json(cached, {
                headers: { 'Cache-Control': 'public, max-age=900' },
            });
        }

        try {
            let data = finnhubApiKey
                ? await fetchJapaneseStockFinnhub(symbol, finnhubApiKey)
                : null;

            if (!data) {
                data = await fetchYahoo(`${symbol}.T`, symbol, { isJapanese: true });
            }

            if (!data) {
                return json({ error: 'No data available' }, { status: 404 });
            }

            setCache(cacheKey, data);
            return json(data, {
                headers: { 'Cache-Control': 'public, max-age=900' },
            });
        } catch {
            return json({ error: 'An internal server error occurred' }, { status: 500 });
        }
    }

    const upperSymbol = symbol?.toUpperCase();
    if (!upperSymbol || !/^[A-Z]{1,5}$/.test(upperSymbol)) {
        return json({ error: 'Invalid symbol' }, { status: 400 });
    }

    const cached = getCached(upperSymbol);
    if (cached) {
        return json(cached, {
            headers: { 'Cache-Control': 'public, max-age=900' },
        });
    }

    const isCrypto = CRYPTO_SYMBOLS.has(upperSymbol);

    try {
        let data = null;

        if (finnhubApiKey) {
            if (isCrypto) {
                const quoteSymbol = `BINANCE:${upperSymbol}USDT`;
                const quoteRes = await fetch(
                    `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(quoteSymbol)}&token=${finnhubApiKey}`
                );

                if (quoteRes.ok) {
                    const quote = await quoteRes.json();
                    if (quote.c && quote.c !== 0) {
                        data = {
                            symbol: upperSymbol,
                            name: CRYPTO_NAMES[upperSymbol] || upperSymbol,
                            logo: '',
                            industry: 'Cryptocurrency',
                            price: quote.c,
                            change: quote.d ?? 0,
                            changePercent: quote.dp ?? 0,
                            currency: 'USD',
                            isCrypto: true,
                            isJapanese: false,
                        };
                    }
                }
            } else {
                const [quoteRes, profileRes] = await Promise.all([
                    fetch(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(upperSymbol)}&token=${finnhubApiKey}`),
                    fetch(`https://finnhub.io/api/v1/stock/profile2?symbol=${encodeURIComponent(upperSymbol)}&token=${finnhubApiKey}`),
                ]);

                if (quoteRes.ok && profileRes.ok) {
                    const [quote, profile] = await Promise.all([quoteRes.json(), profileRes.json()]);
                    if (quote.c && quote.c !== 0) {
                        data = {
                            symbol: upperSymbol,
                            name: profile.name || upperSymbol,
                            logo: profile.logo || '',
                            industry: profile.finnhubIndustry || '',
                            price: quote.c,
                            change: quote.d ?? 0,
                            changePercent: quote.dp ?? 0,
                            currency: profile.currency || 'USD',
                            isCrypto: false,
                            isJapanese: false,
                        };
                    }
                }
            }
        }

        if (!data) {
            const yahooSymbol = isCrypto ? `${upperSymbol}-USD` : upperSymbol;
            data = await fetchYahoo(yahooSymbol, upperSymbol, { isCrypto });
        }

        if (!data) {
            return json({ error: 'No data available' }, { status: 404 });
        }

        setCache(upperSymbol, data);
        return json(data, {
            headers: { 'Cache-Control': 'public, max-age=900' },
        });
    } catch {
        return json({ error: 'An internal server error occurred' }, { status: 500 });
    }
};
