const express = require('express');
const bodyParser = require('body-parser');
const path = require('path');
const crypto = require('crypto');
const { MongoClient, ServerApiVersion } = require('mongodb');
const YahooFinance = require('yahoo-finance2').default;
require('dotenv').config({ path: path.resolve(__dirname, '.env'), quiet: true });

const app = express();
const port = process.env.PORT || 3000;
const startingCash = 1000;

app.set('views', path.resolve(__dirname, 'templates'));
app.set('view engine', 'ejs');
app.use(bodyParser.urlencoded({ extended: false }));
app.use(express.static(path.resolve(__dirname, 'public')));

/* ---------- Database ---------- */

const client = new MongoClient(process.env.MONGO_URI, { serverApi: ServerApiVersion.v1 });
client.connect();

// One document per user: { username, password, cash, holdings: [{ symbol, shares, purchasePrice }], createdAt }
const users = client.db('CMSC335DB').collection('portfolioUsers');

// The database itself refuses a second account with the same username.
users.createIndex({ username: 1 }, { unique: true }).catch(e => console.error('Index failed:', e.message));

/* ---------- Yahoo Finance prices ---------- */

const yahooFinance = new YahooFinance({ suppressNotices: ['yahooSurvey'] });
const priceCache = {}; // symbol -> { symbol, name, price, time }
const cacheMs = 60 * 1000; // reuse a price for 1 minute to avoid repeat calls

// Returns { symbol, name, price } or { error } with a message for the user.
async function getPrice(symbol) {
    const saved = priceCache[symbol];
    if (saved && Date.now() - saved.time < cacheMs) return saved;

    try {
        const quote = await yahooFinance.quote(symbol);
        if (!quote || !Number.isFinite(quote.regularMarketPrice)) {
            return { error: `"${symbol}" is not a valid ticker symbol.` };
        }
        priceCache[symbol] = { symbol, name: quote.longName || quote.shortName || symbol, price: quote.regularMarketPrice, time: Date.now() };
        return priceCache[symbol];
    } catch (e) {
        console.error(`Price lookup failed for ${symbol}:`, e.message);
        if (/429|too many/i.test(e.message)) {
            return { error: 'Yahoo Finance is getting too many requests. Wait a minute and try again.' };
        }
        return { error: 'Could not reach Yahoo Finance. Please try again later.' };
    }
}

// Stocks and ETFs whose ticker or company name matches the text (whole or partial).
async function searchStocks(text) {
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

/* ---------- Helpers ---------- */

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

/* ---------- Routes ---------- */

app.get('/', (req, res) => {
    res.render('home', { error: null });
});

// Sign up: create the account if the username is unused, then show the buy page.
app.post('/portfolio/create', async (req, res) => {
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
app.post('/portfolio/buyMore', async (req, res) => {
    const user = await findBuyer(req);
    if (!user) return res.redirect('/');
    res.render('createPortfolio', { user, error: null, matches: [] });
});

// Buy one stock: check the ticker and the cash on the server, then save it.
app.post('/portfolio/buy', async (req, res) => {
    const user = await findBuyer(req);
    if (!user) return res.redirect('/');

    const showError = (error, matches = []) => res.render('createPortfolio', { user, error, matches });
    const input = (req.body.symbol || '').trim();
    const shares = parseFloat(req.body.shares);
    if (!input) return showError('Enter a ticker symbol.');
    if (!(shares > 0)) return showError('Enter a number of shares greater than 0.');

    const symbol = input.toUpperCase();
    const quote = await getPrice(symbol);
    if (quote.error) {
        // Not a ticker: offer companies whose name matches what was typed.
        const matches = await searchStocks(input);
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
app.post('/portfolio/login', async (req, res) => {
    const user = await users.findOne({ username: cleanUsername(req.body.username) });
    if (!user || user.password !== req.body.password) {
        return res.render('home', { error: 'Wrong username or password.' });
    }

    // One price request per different stock, all at the same time.
    const symbols = [...new Set(user.holdings.map(h => h.symbol))];
    const quotes = await Promise.all(symbols.map(s => getPrice(s)));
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

app.listen(port, () => {
    console.log(`Web server started and running at http://localhost:${port}`);
});
