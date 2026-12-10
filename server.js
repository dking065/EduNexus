
const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const cookieParser = require("cookie-parser");
const rateLimit = require("express-rate-limit");
const path = require("path");
require("dotenv").config();

const app = express();

app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "public")));

mongoose.connect(process.env.MONGO_URI)
    .then(() => console.log("MongoDB Connected Successfully"))
    .catch(err => console.error("MongoDB Error:", err.message));

// MODELS
const Admin = mongoose.model("Admin", new mongoose.Schema({
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true }
}));

const Student = mongoose.model("Student", new mongoose.Schema({
    name: { type: String, required: true },
    roll: { type: String, required: true, unique: true },
    email: { type: String, required: true },
    course: { type: String, required: true }
}, { timestamps: true }));

const Faculty = mongoose.model("Faculty", new mongoose.Schema({
    name: { type: String, required: true },
    subject: { type: String, required: true },
    email: { type: String, default: "" }
}, { timestamps: true }));

const Attendance = mongoose.model("Attendance", new mongoose.Schema({
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    date: { type: String, required: true },
    status: { type: String, enum: ["Present", "Absent"], required: true }
}, { timestamps: true }));

Attendance.schema.index({ studentId: 1, date: 1 }, { unique: true });

const Fee = mongoose.model("Fee", new mongoose.Schema({
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    amount: { type: Number, default: 25000 },
    status: { type: String, enum: ["Paid", "Pending"], default: "Pending" }
}, { timestamps: true }));

const Notice = mongoose.model("Notice", new mongoose.Schema({
    title: { type: String, required: true },
    description: { type: String, required: true },
    date: { type: String, default: () => new Date().toLocaleDateString("en-IN") }
}, { timestamps: true }));

// ADMIN AUTHENTICATION
function authenticate(req, res, next) {
    const token = req.cookies.token;

    if (!token) {
        return res.status(401).json({ message: "Please login first" });
    }

    try {
        const user = jwt.verify(token, process.env.JWT_SECRET);

        if (user.role !== "admin") {
            return res.status(403).json({ message: "Access denied" });
        }

        req.user = user;
        next();
    } catch {
        res.clearCookie("token");
        return res.status(401).json({ message: "Session expired. Login again." });
    }
}

const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    message: { message: "Too many login attempts. Try later." }
});

// LOGIN
app.post("/api/login", loginLimiter, async (req, res) => {
    try {
        const { email, password } = req.body;

        if (typeof email !== "string" || typeof password !== "string") {
            return res.status(400).json({ message: "Invalid input" });
        }

        const admin = await Admin.findOne({
            email: email.trim().toLowerCase()
        });

        if (!admin || !(await bcrypt.compare(password, admin.password))) {
            return res.status(401).json({ message: "Invalid email or password" });
        }

        const token = jwt.sign(
            { id: admin._id.toString(), role: "admin" },
            process.env.JWT_SECRET,
            { expiresIn: "2h" }
        );

        res.cookie("token", token, {
            httpOnly: true,
            sameSite: "strict",
            secure: process.env.NODE_ENV === "production",
            maxAge: 2 * 60 * 60 * 1000
        });

        res.json({ message: "Login successful" });

    } catch (err) {
        res.status(500).json({ message: "Server error" });
    }
});

// CHECK LOGIN
app.get("/api/me", authenticate, (req, res) => {
    res.json({ loggedIn: true, role: "admin" });
});

// LOGOUT
app.post("/api/logout", (req, res) => {
    res.clearCookie("token", {
        httpOnly: true,
        sameSite: "strict",
        secure: process.env.NODE_ENV === "production"
    });

    res.json({ message: "Logged out successfully" });
});

// DASHBOARD
app.get("/api/dashboard", authenticate, async (req, res) => {
    try {
        const [
            students,
            faculty,
            courses,
            paidFees,
            pendingFees,
            attendanceCount
        ] = await Promise.all([
            Student.countDocuments(),
            Faculty.countDocuments(),
            Student.distinct("course"),
            Fee.aggregate([
                { $match: { status: "Paid" } },
                { $group: { _id: null, total: { $sum: "$amount" } } }
            ]),
            Fee.aggregate([
                { $match: { status: "Pending" } },
                { $group: { _id: null, total: { $sum: "$amount" } } }
            ]),
            Attendance.aggregate([
                {
                    $group: {
                        _id: null,
                        present: { $sum: { $cond: [{ $eq: ["$status", "Present"] }, 1, 0] } },
                        total: { $sum: 1 }
                    }
                }
            ])
        ]);

        const attendanceData = attendanceCount[0] || { present: 0, total: 0 };

        res.json({
            students,
            faculty,
            courses: courses.length,
            attendance: attendanceData.total
                ? Math.round(attendanceData.present / attendanceData.total * 100)
                : 0,
            collected: paidFees[0]?.total || 0,
            pending: pendingFees[0]?.total || 0
        });

    } catch {
        res.status(500).json({ message: "Dashboard error" });
    }
});

// STUDENTS: READ
app.get("/api/students", authenticate, async (req, res) => {
    try {
        const students = await Student.find().sort({ createdAt: -1 });
        res.json(students);
    } catch {
        res.status(500).json({ message: "Unable to load students" });
    }
});

// STUDENTS: ADD
app.post("/api/students", authenticate, async (req, res) => {
    try {
        const { name, roll, email, course } = req.body;

        if (![name, roll, email, course].every(v =>
            typeof v === "string" && v.trim()
        )) {
            return res.status(400).json({ message: "All fields are required" });
        }

        const student = await Student.create({
            name: name.trim(),
            roll: roll.trim().toUpperCase(),
            email: email.trim(),
            course: course.trim()
        });

        await Fee.create({ studentId: student._id });

        res.status(201).json(student);

    } catch (err) {
        res.status(err.code === 11000 ? 409 : 500).json({
            message: err.code === 11000 ? "Roll number already exists" : "Unable to add student"
        });
    }
});

// STUDENTS: UPDATE
app.put("/api/students/:id", authenticate, async (req, res) => {
    try {
        const { name, roll, email, course } = req.body;

        if (![name, roll, email, course].every(v =>
            typeof v === "string" && v.trim()
        )) {
            return res.status(400).json({ message: "All fields are required" });
        }

        const student = await Student.findByIdAndUpdate(
            req.params.id,
            {
                name: name.trim(),
                roll: roll.trim().toUpperCase(),
                email: email.trim(),
                course: course.trim()
            },
            { new: true, runValidators: true }
        );

        if (!student) return res.status(404).json({ message: "Student not found" });

        res.json(student);

    } catch (err) {
        res.status(err.code === 11000 ? 409 : 400).json({
            message: "Unable to update student"
        });
    }
});

// STUDENTS: DELETE
app.delete("/api/students/:id", authenticate, async (req, res) => {
    try {
        const student = await Student.findByIdAndDelete(req.params.id);

        if (!student) return res.status(404).json({ message: "Student not found" });

        await Promise.all([
            Fee.deleteMany({ studentId: student._id }),
            Attendance.deleteMany({ studentId: student._id })
        ]);

        res.json({ message: "Student deleted successfully" });

    } catch {
        res.status(400).json({ message: "Invalid student ID" });
    }
});

// FACULTY: READ
app.get("/api/faculty", authenticate, async (req, res) => {
    res.json(await Faculty.find().sort({ createdAt: -1 }));
});

// FACULTY: ADD
app.post("/api/faculty", authenticate, async (req, res) => {
    try {
        const { name, subject, email } = req.body;

        if (typeof name !== "string" || !name.trim() ||
            typeof subject !== "string" || !subject.trim()) {
            return res.status(400).json({ message: "Name and subject required" });
        }

        const faculty = await Faculty.create({
            name: name.trim(),
            subject: subject.trim(),
            email: typeof email === "string" ? email.trim() : ""
        });

        res.status(201).json(faculty);
    } catch {
        res.status(500).json({ message: "Faculty error" });
    }
});

// FACULTY: DELETE
app.delete("/api/faculty/:id", authenticate, async (req, res) => {
    try {
        const result = await Faculty.findByIdAndDelete(req.params.id);
        if (!result) return res.status(404).json({ message: "Not found" });
        res.json({ message: "Faculty deleted" });
    } catch {
        res.status(400).json({ message: "Invalid ID" });
    }
});

// ATTENDANCE: READ
app.get("/api/attendance", authenticate, async (req, res) => {
    const date = typeof req.query.date === "string"
        ? req.query.date : new Date().toISOString().slice(0, 10);

    const records = await Attendance.find({ date }).populate("studentId");
    res.json(records);
});

// ATTENDANCE: SAVE
app.post("/api/attendance", authenticate, async (req, res) => {
    try {
        const { date, records } = req.body;

        if (typeof date !== "string" ||
            !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
            !Array.isArray(records) || records.length > 500) {
            return res.status(400).json({ message: "Invalid attendance data" });
        }

        const valid = records.every(r =>
            mongoose.isValidObjectId(r.studentId) &&
            ["Present", "Absent"].includes(r.status)
        );

        if (!valid) return res.status(400).json({ message: "Invalid records" });

        const operations = records.map(r => ({
            updateOne: {
                filter: { studentId: r.studentId, date },
                update: { $set: { status: r.status } },
                upsert: true
            }
        }));

        if (operations.length) {
            await Attendance.bulkWrite(operations);
        }

        res.json({ message: "Attendance saved successfully" });

    } catch {
        res.status(500).json({ message: "Attendance error" });
    }
});

// FEES: READ
app.get("/api/fees", authenticate, async (req, res) => {
    const fees = await Fee.find().populate("studentId");
    res.json(fees);
});

// FEES: UPDATE
app.put("/api/fees/:id", authenticate, async (req, res) => {
    try {
        const { status } = req.body;

        if (!["Paid", "Pending"].includes(status)) {
            return res.status(400).json({ message: "Invalid status" });
        }

        const fee = await Fee.findByIdAndUpdate(
            req.params.id, { status }, { new: true }
        );

        if (!fee) return res.status(404).json({ message: "Fee not found" });

        res.json(fee);

    } catch {
        res.status(400).json({ message: "Fee update error" });
    }
});

// NOTICES: READ
app.get("/api/notices", authenticate, async (req, res) => {
    res.json(await Notice.find().sort({ createdAt: -1 }));
});

// NOTICES: ADD
app.post("/api/notices", authenticate, async (req, res) => {
    try {
        const { title, description } = req.body;

        if (typeof title !== "string" || !title.trim() ||
            typeof description !== "string" || !description.trim()) {
            return res.status(400).json({ message: "Title and description required" });
        }

        const notice = await Notice.create({
            title: title.trim(),
            description: description.trim()
        });

        res.status(201).json(notice);
    } catch {
        res.status(500).json({ message: "Notice error" });
    }
});

// NOTICES: DELETE
app.delete("/api/notices/:id", authenticate, async (req, res) => {
    try {
        const result = await Notice.findByIdAndDelete(req.params.id);
        if (!result) return res.status(404).json({ message: "Notice not found" });
        res.json({ message: "Notice deleted" });
    } catch {
        res.status(400).json({ message: "Invalid ID" });
    }
});

// FRONTEND
app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "public", "index.html"));
});

// SERVER
const PORT = process.env.PORT || 5000;

mongoose.connection.once("open", () => {
    app.listen(PORT, () => {
        console.log("EduNexus running at http://localhost:" + PORT);
    });
});
