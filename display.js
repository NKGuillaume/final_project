const express = require('express');
const YahooFinance = require('yahoo-finance2').default;
const path = require('node:path');

const app = express();
const yahooFinance = new YahooFinance();
const defaultSymbol = 'AAPL';
const port = process.env.PORT || 3000;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'templates'));

app.get('/', async (req, res) => {
    const rawSymbol = req.query.symbol;
    const symbol = rawSymbol === undefined
        ? defaultSymbol
        : typeof rawSymbol === 'string'
            ? rawSymbol.trim().toUpperCase()
            : '';

    if (!/^[A-Z0-9.^=_-]{1,20}$/.test(symbol)) {
        return res.status(400).render('summary', {
            symbol,
            quote: null,
            error: 'Enter a valid ticker symbol (up to 20 letters, numbers, or . ^ = _ - characters).'
        });
    }

    try {
        const result = await yahooFinance.quote(symbol);
        const currency = result.currency || null;
        const formatNumber = (value) => Number.isFinite(value) ? value.toFixed(2) : null;
        const quote = {
            name: result.longName || result.shortName || symbol,
            currency,
            price: formatNumber(result.regularMarketPrice),
            change: formatNumber(result.regularMarketChange),
            changePercent: formatNumber(result.regularMarketChangePercent),
            dayLow: formatNumber(result.regularMarketDayLow),
            dayHigh: formatNumber(result.regularMarketDayHigh),
            marketTime: result.regularMarketTime instanceof Date
                ? result.regularMarketTime.toLocaleString()
                : null
        };

        return res.render('summary', { symbol, quote, error: null });
    } catch (error) {
        console.error(`Yahoo Finance quote request failed for ${symbol}:`, error);
        return res.status(502).render('summary', {
            symbol,
            quote: null,
            error: 'The quote could not be retrieved right now. Please try again later.'
        });
    }
});

app.listen(port, () => {
    console.log(`Stock quote app listening on http://localhost:${port}`);
});