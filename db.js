const { MongoClient, ServerApiVersion } = require('mongodb');

const client = new MongoClient(process.env.MONGO_URI, { serverApi: ServerApiVersion.v1 });
client.connect();

// One document per user: { username, password, cash, holdings: [{ symbol, shares, purchasePrice }], createdAt }
const users = client.db('CMSC335DB').collection('portfolioUsers');

// The database itself refuses a second account with the same username.
users.createIndex({ username: 1 }, { unique: true }).catch(e => console.error('Index failed:', e.message));

module.exports = users;
