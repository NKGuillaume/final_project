const express = require("express");
const app = express();
const path = require("path");
const bodyParser = require("body-parser");
const mongoose = require("mongoose");
const session = require("express-session");

require("dotenv").config({ path: path.resolve(__dirname, ".env") });

const portNumber = process.env.PORT || 7003;
const databaseName = "stock";
const uri = process.env.MONGO_CONNECTION_STRING;

// Middleware & View Engine
app.use(bodyParser.urlencoded({ extended: false }));
app.use(express.static(path.resolve(__dirname, "public")));
app.set("view engine", "ejs");
app.set("views", path.resolve(__dirname, "templates"));

app.use(
  session({
    secret: process.env.SESSION_SECRET || "dev-secret",
    resave: false,
    saveUninitialized: false,
  })
);

// Connect to MongoDB with Mongoose
mongoose
  .connect(uri, { dbName: databaseName })
  .then(() => console.log(`Connected to MongoDB (${databaseName})`))
  .catch((err) => console.error("MongoDB connection error:", err));

// Routes
const authRouter = require("./routes/auth");
app.use("/", authRouter);

app.get("/", (req, res) => {
  res.redirect("/login");
});

app.get("/dashboard", (req, res) => {
  if (!req.session.userId) {
    return res.redirect("/login");
  }
  res.send(`<h2>Welcome, ${req.session.username}!</h2>
            <form action="/logout" method="POST">
              <button type="submit">Log Out</button>
            </form>`);
});

app.listen(portNumber);
console.log(`main URL http://localhost:${portNumber}/`);