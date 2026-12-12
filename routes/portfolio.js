const express = require('express');
const crypto = require('crypto');
const users = require('../db');
const prices = require('../services/prices');

const router = express.Router();
const startingCash = 1000;

function cleanUsername(value) {
    return (value || '').trim().toLowerCase();
}

// The buy form sends back the username plus a random token made at sign-up,
// so nobody can buy on someone else's account by typing their username.
async function findBuyer(req) {
    const { username, token } = req.body;
    if (typeof token !== 'string' || !token) return null;
    return users.findOne({ username: cleanUsername(username), token });
}

// Sign up: create the account if the username is unused, then show the buy page.
router.post('/create', async (req, res) => {
    const username = cleanUsername(req.body.username);
    const password = req.body.password || '';
    if (!username || !password) {
        return res.render('home', { error: 'Enter a username and a password.' });
    }

    // shortcut: password stored as plain text (team's choice); hash it before real use.
    const user = { username, password, cash: startingCash, holdings: [], createdAt: new Date(), token: crypto.randomBytes(32).toString('hex') };
    try {
        await users.insertOne(user);
    } catch (e) {
        if (e.code === 11000) return res.render('home', { error: 'Username already taken.' });
        throw e;
    }
    res.render('createPortfolio', { user, error: null, matches: [] });
});

// Back to the buy page from the confirmation page.
router.post('/buyMore', async (req, res) => {
    const user = await findBuyer(req);
    if (!user) return res.redirect('/');
    res.render('createPortfolio', { user, error: null, matches: [] });
});

// Buy one stock: check the ticker and the cash on the server, then save it.
router.post('/buy', async (req, res) => {
    const user = await findBuyer(req);
    if (!user) return res.redirect('/');

    const showError = (error, matches = []) => res.render('createPortfolio', { user, error, matches });
    const input = (req.body.symbol || '').trim();
    const shares = parseFloat(req.body.shares);
    if (!input) return showError('Enter a ticker symbol.');
    if (!(shares > 0)) return showError('Enter a number of shares greater than 0.');

    const symbol = input.toUpperCase();
    const quote = await prices.getPrice(symbol);
    if (quote.error) {
        // Not a ticker: offer companies whose name matches what was typed.
        const matches = await prices.search(input);
        return showError(matches.length ? `"${input}" is not a ticker. Did you mean one of these?` : quote.error, matches);
    }

    const cost = shares * quote.price;
    // Subtracts the cost only if the cash still covers it, in one database step.
    const result = await users.updateOne(
        { username: user.username, cash: { $gte: cost } },
        { $inc: { cash: -cost }, $push: { holdings: { symbol, shares, purchasePrice: quote.price } } }
    );
    if (result.modifiedCount === 0) {
        return showError(`Not enough cash: ${shares} shares of ${symbol} cost $${cost.toFixed(2)} but you have $${user.cash.toFixed(2)}.`);
    }

    res.render('confirmation', { user: await users.findOne({ username: user.username }) });
});

// Log in: check the password, then value every holding at today's price.
router.post('/login', async (req, res) => {
    const user = await users.findOne({ username: cleanUsername(req.body.username) });
    if (!user || user.password !== req.body.password) {
        return res.render('home', { error: 'Wrong username or password.' });
    }

    // One price request per different stock, all at the same time.
    const symbols = [...new Set(user.holdings.map(h => h.symbol))];
    const quotes = await Promise.all(symbols.map(s => prices.getPrice(s)));
    const current = {};
    symbols.forEach((s, i) => current[s] = quotes[i].price ?? null);

    let invested = 0;
    let value = 0;
    const rows = user.holdings.map(h => {
        const price = current[h.symbol];
        const cost = h.shares * h.purchasePrice;
        // Without a current price, count the holding at what was paid (no gain or loss).
        const worth = price === null ? cost : h.shares * price;
        invested += cost;
        value += worth;
        return { ...h, currentPrice: price, gain: price === null ? null : worth - cost };
    });
    const gain = value - invested;
    const gainPercent = invested > 0 ? (gain / invested) * 100 : 0;

    res.render('viewPortfolio', { user, rows, invested, value, gain, gainPercent, missingPrices: symbols.some(s => current[s] === null) });
});

module.exports = router;
