const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
    username: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    cash: { type: Number, default: 1000 },
    token: String, // secret value sent with the buy form
    holdings: [{
        symbol: String,
        shares: Number,
        purchasePrice: Number,
    }],
    createdAt: { type: Date, default: Date.now },
}, { collection: 'portfolioUsers' });

module.exports = mongoose.model('User', userSchema);
