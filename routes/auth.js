const express = require("express");
const { promisify } = require("util");
const { randomBytes, scrypt, timingSafeEqual } = require("crypto");
const { MongoClient, ServerApiVersion } = require("mongodb");

const router = express.Router();
const databaseName = "CMSC335DB";
const collectionName = "usersCollection";
const client = new MongoClient(process.env.MONGO_CONNECTION_STRING, {
    serverApi: ServerApiVersion.v1
});
const scryptAsync = promisify(scrypt);
let users;

async function getUsers() {
    if (!users) {
        await client.connect();
        const collection = client.db(databaseName).collection(collectionName);
        await collection.createIndex({ username: 1 }, { unique: true });
        users = collection;
    }

    return users;
}

async function hashPassword(password) {
    const salt = randomBytes(16).toString("hex");
    const hash = await scryptAsync(password, salt, 64);
    return `${salt}:${hash.toString("hex")}`;
}

async function passwordMatches(password, storedHash) {
    const [salt, savedHash] = storedHash.split(":");
    const hash = await scryptAsync(password, salt, 64);
    const saved = Buffer.from(savedHash, "hex");
    return saved.length === hash.length && timingSafeEqual(saved, hash);
}

function showLogin(res, mode, error, status = 200) {
    return res.status(status).render("login", { mode, error });
}

function startSession(req, user) {
    return new Promise((resolve, reject) => {
        req.session.regenerate((error) => {
            if (error) return reject(error);

            req.session.userId = user._id.toString();
            req.session.username = user.username;
            req.session.save((error) => error ? reject(error) : resolve());
        });
    });
}

router.get("/login", (req, res) => {
    res.render("login", { mode: "login", error: null });
});

router.post("/login", async (req, res) => {
    const username = typeof req.body.username === "string"
        ? req.body.username.trim().toLowerCase()
        : "";
    const password = req.body.password;

    if (!/^[a-z0-9_-]{3,30}$/.test(username)
        || typeof password !== "string"
        || password.length > 128) {
        return showLogin(res, "login", "Invalid username or password.", 400);
    }

    try {
        const user = await (await getUsers()).findOne({ username });
        if (!user || !(await passwordMatches(password, user.passwordHash))) {
            return showLogin(res, "login", "Invalid username or password.", 401);
        }

        await startSession(req, user);
        return res.redirect("/dashboard");
    } catch (error) {
        console.error("Login failed:", error);
        return showLogin(res, "login", "Unable to sign in right now.", 500);
    }
});

router.get("/register", (req, res) => {
    res.render("login", { mode: "register", error: null });
});

router.post("/register", async (req, res) => {
    const username = typeof req.body.username === "string"
        ? req.body.username.trim().toLowerCase()
        : "";
    const password = req.body.password;

    if (!/^[a-z0-9_-]{3,30}$/.test(username)) {
        return showLogin(res, "register", "Use 3–30 letters, numbers, underscores, or hyphens.", 400);
    }
    if (typeof password !== "string" || password.length < 8 || password.length > 128) {
        return showLogin(res, "register", "Password must be 8–128 characters.", 400);
    }

    try {
        const result = await (await getUsers()).insertOne({
            username,
            passwordHash: await hashPassword(password),
            createdAt: new Date()
        });

        await startSession(req, { _id: result.insertedId, username });
        return res.redirect("/dashboard");
    } catch (error) {
        if (error.code === 11000) {
            return showLogin(res, "register", "That username is already taken.", 409);
        }

        console.error("Registration failed:", error);
        return showLogin(res, "register", "Unable to create your account right now.", 500);
    }
});

router.post("/logout", (req, res) => {
    req.session.destroy((error) => {
        if (error) {
            console.error("Logout failed:", error);
            return res.status(500).send("Unable to log out right now.");
        }

        res.clearCookie("connect.sid");
        return res.redirect("/login");
    });
});

module.exports = router;
