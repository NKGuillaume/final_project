const express = require('express');
const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env'), quiet: true });

const portfolioRouter = require('./routes/portfolio');

const app = express();
const port = process.env.PORT || 3000;

app.set('views', path.resolve(__dirname, 'templates'));
app.set('view engine', 'ejs');
app.use(express.static(path.resolve(__dirname, 'public')));
app.use(express.urlencoded({ extended: false }));

// Connect to MongoDB with Mongoose
mongoose.connect(process.env.MONGO_URI, { dbName: 'CMSC335DB' })
    .then(() => console.log('Connected to MongoDB'))
    .catch(err => console.error('MongoDB connection failed:', err.message));

app.get('/', (req, res) => {
    res.render('home', { error: null });
});

// All /portfolio/... pages are in routes/portfolio.js
app.use('/portfolio', portfolioRouter);

app.listen(port, () => {
    console.log(`Web server started and running at http://localhost:${port}`);
});
