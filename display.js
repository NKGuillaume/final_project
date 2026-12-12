const express = require('express');
const bodyParser = require('body-parser');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env'), quiet: true });

const app = express();
const port = process.env.PORT || 3000;

app.set('views', path.resolve(__dirname, 'templates'));
app.set('view engine', 'ejs');
app.use(bodyParser.urlencoded({ extended: false }));
app.use(express.static(path.resolve(__dirname, 'public')));

app.use('/', require('./routes/accounts'));
app.use('/portfolio', require('./routes/portfolio'));

app.listen(port, () => {
    console.log(`Web server started and running at http://localhost:${port}`);
});
