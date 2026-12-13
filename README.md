# CMSC335 Final Project: Stock Portfolio

**Submitted by:** Brook Dawit (directory id: 120933301)

**Group Members:** TODO: list each member as Name (directory id), or delete this line if you worked alone

**App Description:** Users sign up with $1,000 in play money, buy real stocks and ETFs at today's market prices, and log in later to see how much each holding and the whole portfolio has gained or lost.

**YouTube Video Link:** TODO: paste the link to your demo video

**APIs:** Yahoo Finance, used through the [yahoo-finance2](https://github.com/gadicc/yahoo-finance2) npm package (`quote` for live prices, `search` to find a ticker from a company name)

**Contact Email:** TODO: your terpmail address

**Deployed App Link:** https://final-project-tm6a.onrender.com/

---

## How the app works

1. **Create Portfolio:** pick a username and password. The account starts with $1,000 in cash.
2. **Buy stocks:** enter a ticker (for example `AAPL`) and a number of shares; fractional shares are allowed. If you type a company name instead (for example `apple`), the app looks it up and lists matching tickers. The server checks that you have enough cash before saving the purchase.
3. **Log In** later: every holding is priced again at today's price, showing the gain or loss per stock, plus the total invested, current value, overall gain or loss and cash left over.

## How it meets the project requirements

| Requirement | Where |
|---|---|
| Node.js and Express | `display.js` starts the Express server and renders EJS templates from `templates/` |
| `express.Router()` | `routes/portfolio.js` holds the sign-up, buy and log-in endpoints, mounted at `/portfolio` |
| MongoDB through Mongoose | `models/User.js` defines the Mongoose schema; `routes/portfolio.js` saves and reads users and their stocks with it |
| Forms | Create Portfolio, Log In and Buy forms in `templates/home.ejs` and `templates/createPortfolio.ejs` |
| CSS file with a Google font | `public/css/style.css` uses `background-color`, `color` and `font-size`, and loads Spectral and Public Sans from Google Fonts |
| API | `routes/portfolio.js` gets live prices and company search results from Yahoo Finance |
| Deployed online | Render, link above |

## Project structure

```
display.js            starts Express, connects to MongoDB, shows the home page
routes/portfolio.js   express.Router(): sign up, buy, log in, Yahoo Finance calls
models/User.js        Mongoose schema for a user and their stocks
templates/            EJS pages
public/css/style.css  stylesheet
```

## Run it on your computer

You need **Node.js 22 or newer** (check with `node -v`) and a MongoDB Atlas connection string.

1. Open a terminal in the `final_project` folder.

2. Install the packages (only the first time, or after `package.json` changes):

   ```
   npm install
   ```

3. Create a file named `.env` in the `final_project` folder with these two lines. Use your own Atlas database user and password. Never commit this file; it is already in `.gitignore`.

   ```
   MONGO_URI="mongodb+srv://YOUR_USER:YOUR_PASSWORD@YOUR_CLUSTER.mongodb.net/"
   PORT=3000
   ```

   The app stores its data in the `CMSC335DB` database, collection `portfolioUsers`.

4. Start the server:

   ```
   npm start
   ```

   (This runs `node display.js`.) You should see:

   ```
   Web server started and running at http://localhost:3000
   Connected to MongoDB
   ```

5. Open http://localhost:3000 in your browser.

## If it does not start

- **`bad auth : authentication failed`**: the username or password in `MONGO_URI` is wrong. Check it in Atlas under **Database Access**.
- **`MongoDB connection failed`**, or pages load for about 10 seconds and then fail: your IP address is not allowed. Add it in Atlas under **Network Access** (on Render, allow `0.0.0.0/0`).
- **`EADDRINUSE`**: something is already using port 3000. Stop it, or change `PORT` in `.env`.
- **"Could not find a price" or prices show as Unavailable**: check the ticker. If it is right, Yahoo Finance may be limiting requests; wait a minute and try again.
