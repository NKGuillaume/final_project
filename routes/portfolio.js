const express = require('express');
const crypto = require('crypto');
const YahooFinance = require('yahoo-finance2').default;
const User = require('../models/User');

const router = express.Router();
const yahooFinance = new YahooFinance({ suppressNotices: ['yahooSurvey'] });

// Today's price of a stock from Yahoo Finance, or null if it can't be found.
async function getPrice(symbol) {
    try {
        // chart() instead of quote(): quote() needs a Yahoo "crumb" that Yahoo refuses (429) from Render's servers
        const chart = await yahooFinance.chart(symbol, { period1: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000), interval: '1d' });
        return chart.meta.regularMarketPrice ?? null;
    } catch (err) {
        console.error(`Price lookup failed for ${symbol}:`, err.message);
        return null;
    }
}

// Stocks whose ticker or company name contains the text, for example "goo" finds GOOG and GT (Goodyear).
async function searchStocks(text) {
    try {
        const result = await yahooFinance.search(text, { newsCount: 0, quotesCount: 20 });
        const stocks = result.quotes
            .filter(q => q.quoteType === 'EQUITY' || q.quoteType === 'ETF')
            .map(q => ({ symbol: q.symbol, name: q.longname || q.shortname || q.symbol }));
        // Yahoo also returns loose matches; keep the ones that really contain the text, if any do.
        const lower = text.toLowerCase();
        const containing = stocks.filter(s => s.symbol.toLowerCase().includes(lower) || s.name.toLowerCase().includes(lower));
        return containing.length > 0 ? containing : stocks;
    } catch (err) {
        return [];
    }
}

// The buy forms send the username and the token made at sign-up,
// so nobody can buy stocks on someone else's account.
async function findUser(req) {
    if (!req.body.token) return null;
    return User.findOne({ username: req.body.username, token: req.body.token });
}

// Sign up
router.post('/create', async (req, res) => {
    const username = (req.body.username || '').trim().toLowerCase();
    const password = req.body.password;
    if (!username || !password) {
        return res.render('home', { error: 'Enter a username and a password.' });
    }

    if (await User.findOne({ username })) {
        return res.render('home', { error: 'Username already taken.' });
    }

    const user = await User.create({
        username,
        password,
        token: crypto.randomBytes(16).toString('hex'),
    });
    res.render('createPortfolio', { user, error: null, matches: [] });
});

// Back to the buy page from the confirmation page
router.post('/buyMore', async (req, res) => {
    const user = await findUser(req);
    if (!user) return res.redirect('/');
    res.render('createPortfolio', { user, error: null, matches: [] });
});

// Step 1 and 2: search by name or ticker. Picking a company from the list sends its exact ticker back here.
router.post('/search', async (req, res) => {
    const user = await findUser(req);
    if (!user) return res.redirect('/');

    const input = (req.body.symbol || '').trim();
    const symbol = input.toUpperCase();
    const matches = await searchStocks(input);
    const exact = matches.find(m => m.symbol === symbol);

    if (!exact && matches.length > 0) {
        return res.render('createPortfolio', { user, error: null, matches, input });
    }

    // An exact ticker (or one Yahoo's search missed): ask for the number of shares
    const price = await getPrice(symbol);
    if (price === null) {
        return res.render('createPortfolio', { user, error: `No company or ticker found for "${input}".`, matches: [] });
    }
    const selected = { symbol, name: exact ? exact.name : symbol, price };
    res.render('createPortfolio', { user, error: null, matches: [], selected });
});

// Step 3: buy the picked stock
router.post('/buy', async (req, res) => {
    const user = await findUser(req);
    if (!user) return res.redirect('/');

    const symbol = (req.body.symbol || '').trim().toUpperCase();
    const shares = Number(req.body.shares);

    const price = await getPrice(symbol);
    if (price === null) {
        return res.render('createPortfolio', { user, error: `Could not find a price for "${symbol}". Search again.`, matches: [] });
    }
    // Keep the picked stock on screen so they can fix the number of shares
    const selected = { symbol, name: req.body.name || symbol, price };

    if (!(shares > 0)) {
        return res.render('createPortfolio', { user, error: 'Enter a number of shares greater than 0.', matches: [], selected });
    }

    const cost = shares * price;
    if (cost > user.cash) {
        const error = `Not enough cash: ${shares} shares of ${symbol} cost $${cost.toFixed(2)} but you have $${user.cash.toFixed(2)}.`;
        return res.render('createPortfolio', { user, error, matches: [], selected });
    }

    user.cash -= cost;
    user.holdings.push({ symbol, shares, purchasePrice: price });
    await user.save();
    res.render('confirmation', { user });
});

// Log in and see the portfolio at today's prices
router.post('/login', async (req, res) => {
    const username = (req.body.username || '').trim().toLowerCase();
    const user = await User.findOne({ username });
    if (!user || user.password !== req.body.password) {
        return res.render('home', { error: 'Wrong username or password.' });
    }
    // Accounts made before tokens existed get one now, so "Buy More Stock" works for them
    if (!user.token) {
        user.token = crypto.randomBytes(16).toString('hex');
        await user.save();
    }
    await showPortfolio(user, res);
});

// From the confirmation page to the portfolio page, without typing the password again
router.post('/view', async (req, res) => {
    const user = await findUser(req);
    if (!user) return res.redirect('/');
    await showPortfolio(user, res);
});

async function showPortfolio(user, res) {
    let invested = 0;
    let value = 0;
    let missingPrices = false;
    const rows = [];

    for (const h of user.holdings) {
        const cost = h.shares * h.purchasePrice;
        const currentPrice = await getPrice(h.symbol);
        let rowGain = null;

        if (currentPrice === null) {
            missingPrices = true;
            value += cost; // no price today, so count it at the price paid
        } else {
            value += h.shares * currentPrice;
            rowGain = h.shares * currentPrice - cost;
        }
        invested += cost;

        rows.push({ symbol: h.symbol, shares: h.shares, purchasePrice: h.purchasePrice, currentPrice, gain: rowGain });
    }

    const gain = value - invested;
    const gainPercent = invested > 0 ? (gain / invested) * 100 : 0;

    res.render('viewPortfolio', { user, rows, invested, value, gain, gainPercent, missingPrices });
}

module.exports = router;
