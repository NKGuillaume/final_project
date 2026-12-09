const express = require("express");
const path = require("path");
const { promisify } = require("util");
const { randomBytes, scrypt, timingSafeEqual } = require("crypto");
const { MongoClient, ServerApiVersion } = require("mongodb");

require("dotenv").config({ path: path.resolve(__dirname, "..", ".env") });

const router = express.Router();
const databaseName = "CMSC335DB";
const collectionName = "usersCollection";
const uri = process.env.MONGO_CONNECTION_STRING;

if (!uri) {
    throw new Error("MONGO_CONNECTION_STRING is required to use the authentication routes.");
}

const client = new MongoClient(uri, { serverApi: ServerApiVersion.v1 });
const scryptAsync = promisify(scrypt);
let usersCollectionPromise;

function getUsersCollection() {
    if (!usersCollectionPromise) {
        usersCollectionPromise = client.connect()
            .then(() => client.db(databaseName).collection(collectionName))
            .then(async (collection) => {
                await collection.createIndex({ username: 1 }, { unique: true });
                return collection;
            });
    }

    return usersCollectionPromise;
}

function renderAuthPage(res, mode, error, status = 200) {
    return res.status(status).render("login", { mode, error });
}

function normalizeUsername(value) {
    if (typeof value !== "string") {
        return null;
    }

    const username = value.trim().toLowerCase();
    return /^[a-z0-9_-]{3,30}$/.test(username) ? username : null;
}

async function hashPassword(password, salt = randomBytes(16).toString("hex")) {
    const derivedKey = await scryptAsync(password, salt, 64);
    return `${salt}:${derivedKey.toString("hex")}`;
}

async function passwordMatches(password, storedHash) {
    const [salt, storedKey] = storedHash.split(":");
    const derivedKey = await scryptAsync(password, salt, 64);
    const expectedKey = Buffer.from(storedKey, "hex");

    return expectedKey.length === derivedKey.length
        && timingSafeEqual(expectedKey, derivedKey);
}

function establishSession(req, user) {
    return new Promise((resolve, reject) => {
        req.session.regenerate((error) => {
            if (error) {
                reject(error);
                return;
            }

            req.session.userId = user._id.toString();
            req.session.username = user.username;
            req.session.save((saveError) => {
                if (saveError) {
                    reject(saveError);
                    return;
                }

                resolve();
            });
        });
    });
}

router.get("/login", (req, res) => {
    if (req.session.userId) {
        return res.redirect("/dashboard");
    }

    return renderAuthPage(res, "login", null);
});

router.post("/login", async (req, res) => {
    const username = normalizeUsername(req.body.username);
    const password = req.body.password;

    if (!username || typeof password !== "string" || password.length === 0 || password.length > 128) {
        return renderAuthPage(res, "login", "Invalid username or password.", 400);
    }

    try {
        const collection = await getUsersCollection();
        const user = await collection.findOne(
            { username },
            { projection: { username: 1, passwordHash: 1 } }
        );

        if (!user || !(await passwordMatches(password, user.passwordHash))) {
            return renderAuthPage(res, "login", "Invalid username or password.", 401);
        }

        await establishSession(req, user);
        return res.redirect("/dashboard");
    } catch (error) {
        console.error("Login failed:", error);
        return renderAuthPage(res, "login", "Unable to sign in right now. Please try again later.", 500);
    }
});

router.get("/register", (req, res) => {
    if (req.session.userId) {
        return res.redirect("/dashboard");
    }

    return renderAuthPage(res, "register", null);
});

router.post("/register", async (req, res) => {
    const username = normalizeUsername(req.body.username);
    const password = req.body.password;

    if (!username) {
        return renderAuthPage(
            res,
            "register",
            "Username must be 3–30 characters using letters, numbers, underscores, or hyphens.",
            400
        );
    }

    if (typeof password !== "string" || password.length < 8 || password.length > 128) {
        return renderAuthPage(res, "register", "Password must be between 8 and 128 characters.", 400);
    }

    try {
        const collection = await getUsersCollection();
        const passwordHash = await hashPassword(password);
        const result = await collection.insertOne({ username, passwordHash });
        const user = { _id: result.insertedId, username };

        await establishSession(req, user);
        return res.redirect("/dashboard");
    } catch (error) {
        if (error.code === 11000) {
            return renderAuthPage(res, "register", "That username is already taken.", 409);
        }

        console.error("Registration failed:", error);
        return renderAuthPage(res, "register", "Unable to create your account right now. Please try again later.", 500);
    }
});

router.post("/logout", (req, res) => {
    if (!req.session) {
        return res.redirect("/login");
    }

    req.session.destroy((error) => {
        if (error) {
            console.error("Logout failed:", error);
            return res.status(500).send("Unable to log out right now. Please try again.");
        }

        res.clearCookie("connect.sid");
        return res.redirect("/login");
    });
});

module.exports = router;
