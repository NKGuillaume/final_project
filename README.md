# CMSC335 Final Project: Stock Portfolio

Sign up with $1,000, buy stocks at today's prices (from Yahoo Finance), and log in later to see your gain or loss.

## How to start the server

You need **Node.js 22 or newer** (check with `node -v`) and a MongoDB Atlas connection string.

1. Open a terminal in the `final_project` folder.

2. Install the packages (only the first time, or after `package.json` changes):

   ```
   npm install
   ```

3. Create a file named `.env` in the `final_project` folder with these two lines. Use your own Atlas database user and password. Never commit this file; it is already in `.gitignore`.

   ```
   MONGO_URI="mongodb+srv://YOUR_USER:YOUR_PASSWORD@cluster0.hfa7ekw.mongodb.net/"
   PORT=3000
   ```

4. Start the server:

   ```
   npm start
   ```

   (This runs `node display.js`.) You should see:

   ```
   Web server started and running at http://localhost:3000
   ```

5. Open http://localhost:3000 in your browser.

6. To stop the server, press `Ctrl + C` in the terminal.

## If it does not start

- **`bad auth : authentication failed`**: the username or password in `MONGO_URI` is wrong. Check it in Atlas under **Database Access**.
- **The connection times out**: your IP address is not allowed. Add it in Atlas under **Network Access**.
- **`EADDRINUSE`**: something is already using port 3000. Stop it, or change `PORT` in `.env`.
