
require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const Admin = mongoose.model("Admin", new mongoose.Schema({
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true }
}));

async function createAdmin() {
    try {
        await mongoose.connect(process.env.MONGO_URI);

        const email = process.env.ADMIN_EMAIL;
        const password = process.env.ADMIN_PASSWORD;

        if (!email || !password || password.length < 12) {
            throw new Error("Set a valid admin email and a password of at least 12 characters.");
        }

        const existing = await Admin.findOne({ email });

        if (existing) {
            console.log("Admin already exists!");
        } else {
            const hashedPassword = await bcrypt.hash(password, 12);

            await Admin.create({
                email,
                password: hashedPassword
            });

            console.log("Admin account created successfully!");
        }
    } catch (error) {
        console.error("Admin Error:", error.message);
        process.exitCode = 1;
    } finally {
        await mongoose.disconnect();
    }
}

createAdmin();
