const YahooFinance = require('yahoo-finance2').default;

const yahooFinance = new YahooFinance({ suppressNotices: ['yahooSurvey'] });
const cache = {}; // symbol -> { symbol, name, price, time }
const cacheMs = 60 * 1000; // reuse a price for 1 minute to avoid repeat calls

// Returns { symbol, name, price } or { error } with a message for the user.
async function getPrice(symbol) {
    const saved = cache[symbol];
    if (saved && Date.now() - saved.time < cacheMs) return saved;

    try {
        const quote = await yahooFinance.quote(symbol);
        if (!quote || !Number.isFinite(quote.regularMarketPrice)) {
            return { error: `"${symbol}" is not a valid ticker symbol.` };
        }
        cache[symbol] = { symbol, name: quote.longName || quote.shortName || symbol, price: quote.regularMarketPrice, time: Date.now() };
        return cache[symbol];
    } catch (e) {
        console.error(`Price lookup failed for ${symbol}:`, e.message);
        if (/429|too many/i.test(e.message)) {
            return { error: 'Yahoo Finance is getting too many requests. Wait a minute and try again.' };
        }
        return { error: 'Could not reach Yahoo Finance. Please try again later.' };
    }
}

// Stocks and ETFs whose ticker or company name matches the text (whole or partial).
async function search(text) {
    try {
        const result = await yahooFinance.search(text, { newsCount: 0 });
        return result.quotes
            .filter(q => q.symbol && (q.quoteType === 'EQUITY' || q.quoteType === 'ETF'))
            .map(q => ({ symbol: q.symbol, name: q.longname || q.shortname || q.symbol }));
    } catch (e) {
        console.error(`Search failed for ${text}:`, e.message);
        return [];
    }
}

module.exports = { getPrice, search };
