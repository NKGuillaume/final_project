const express = require('express');
const crypto = require('crypto');
const YahooFinance = require('yahoo-finance2').default;
const User = require('../models/User');

const router = express.Router();
const yahooFinance = new YahooFinance({ suppressNotices: ['yahooSurvey'] });

// Today's price of a stock from Yahoo Finance, or null if it can't be found.
async function getPrice(symbol) {
    try {
        const quote = await yahooFinance.quote(symbol);
        return quote?.regularMarketPrice ?? null;
    } catch (err) {
        console.error(`Price lookup failed for ${symbol}:`, err.message);
        return null;
    }
}

// Stocks whose name matches the text, for example "apple" finds AAPL.
async function searchStocks(text) {
    try {
        const result = await yahooFinance.search(text, { newsCount: 0 });
        return result.quotes
            .filter(q => q.quoteType === 'EQUITY' || q.quoteType === 'ETF')
            .map(q => ({ symbol: q.symbol, name: q.longname || q.shortname || q.symbol }));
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

// Buy a stock
router.post('/buy', async (req, res) => {
    const user = await findUser(req);
    if (!user) return res.redirect('/');

    const input = (req.body.symbol || '').trim();
    const symbol = input.toUpperCase();
    const shares = Number(req.body.shares);
    if (!(shares > 0)) {
        return res.render('createPortfolio', { user, error: 'Enter a number of shares greater than 0.', matches: [] });
    }

    const price = await getPrice(symbol);
    if (price === null) {
        // Maybe they typed a company name, so suggest tickers
        const matches = await searchStocks(input);
        const error = matches.length > 0
            ? `"${input}" is not a ticker. Did you mean one of these?`
            : `Could not find a price for "${symbol}". Check the ticker symbol.`;
        return res.render('createPortfolio', { user, error, matches });
    }

    const cost = shares * price;
    if (cost > user.cash) {
        const error = `Not enough cash: ${shares} shares of ${symbol} cost $${cost.toFixed(2)} but you have $${user.cash.toFixed(2)}.`;
        return res.render('createPortfolio', { user, error, matches: [] });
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
