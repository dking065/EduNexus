
// =======================================
// EDUNEXUS - FRONTEND JAVASCRIPT
// Node.js + Express + MongoDB
// =======================================

const $ = id => document.getElementById(id);

let students = [];
let faculty = [];
let fees = [];
let notices = [];
let chart = null;

// Safe HTML output
function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

// API REQUEST
async function api(url, options = {}) {
    const response = await fetch(url, {
        credentials: "same-origin",
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...(options.headers || {})
        }
    });

    const data = await response.json().catch(() => ({}));

    if (response.status === 401 && url !== "/api/login") {
        showLoggedOut();
        throw new Error("Session expired. Please login again.");
    }

    if (!response.ok) {
        throw new Error(data.message || "Something went wrong");
    }

    return data;
}

function showLoggedOut() {
    $("loginScreen").style.display = "flex";
    document.querySelector(".app").style.display = "none";
}

// LOGIN
$("loginForm").addEventListener("submit", async function (e) {
    e.preventDefault();

    const error = $("loginError");
    const button = this.querySelector("button");

    error.textContent = "Checking login...";
    button.disabled = true;

    try {
        await api("/api/login", {
            method: "POST",
            body: JSON.stringify({
                email: $("loginEmail").value.trim(),
                password: $("loginPassword").value
            })
        });

        this.reset();
        await checkLogin();

    } catch (err) {
        error.textContent = err.message;
    } finally {
        button.disabled = false;
    }
});

// CHECK LOGIN
async function checkLogin() {
    try {
        await api("/api/me");

        $("loginScreen").style.display = "none";
        document.querySelector(".app").style.display = "flex";

        await refreshAll();

    } catch (err) {
        showLoggedOut();
    }
}

// LOGOUT
$("logoutBtn").addEventListener("click", async () => {
    try {
        await api("/api/logout", { method: "POST" });
    } catch (err) {
        console.error(err);
    }

    showLoggedOut();
});

// NAVIGATION
function showPage(page) {
    document.querySelectorAll(".page").forEach(p => {
        p.classList.remove("active-page");
    });

    $(page).classList.add("active-page");

    document.querySelectorAll(".nav-link").forEach(link => {
        link.classList.toggle("active", link.dataset.page === page);
    });

    const titles = {
        dashboard: "Dashboard Overview",
        students: "Student Management",
        faculty: "Faculty Management",
        attendance: "Attendance Center",
        fees: "Fee Management",
        notices: "Campus Notice Board"
    };

    $("pageTitle").textContent = titles[page];

    const loaders = {
        dashboard: renderDashboard,
        students: renderStudents,
        faculty: renderFaculty,
        attendance: renderAttendance,
        fees: renderFees,
        notices: renderNotices
    };

    loaders[page]().catch(err => alert(err.message));
}

document.querySelectorAll(".nav-link").forEach(link => {
    link.addEventListener("click", () => showPage(link.dataset.page));
});

document.querySelectorAll("[data-goto]").forEach(button => {
    button.addEventListener("click", () => showPage(button.dataset.goto));
});

// MODAL
function openModal() {
    $("studentModal").classList.add("show");
}

function closeModal() {
    $("studentModal").classList.remove("show");
}

$("openStudentModal").addEventListener("click", openModal);

document.querySelectorAll("[data-close]").forEach(button => {
    button.addEventListener("click", closeModal);
});

// LOAD ALL DATA
async function refreshAll() {
    await Promise.all([
        loadStudents(),
        loadFaculty(),
        loadFees(),
        loadNotices()
    ]);

    await renderDashboard();
}

async function loadStudents() {
    students = await api("/api/students");
}

async function loadFaculty() {
    faculty = await api("/api/faculty");
}

async function loadFees() {
    fees = await api("/api/fees");
}

async function loadNotices() {
    notices = await api("/api/notices");
}

// DASHBOARD
async function renderDashboard() {
    const data = await api("/api/dashboard");

    $("totalStudents").textContent = data.students;
    $("totalFaculty").textContent = data.faculty;
    $("totalCourses").textContent = data.courses;
    $("attendanceRate").textContent = data.attendance + "%";

    $("recentStudents").innerHTML = students.slice(0, 5).map(s => `
        <tr>
            <td>${escapeHTML(s.name)}</td>
            <td>${escapeHTML(s.roll)}</td>
            <td>${escapeHTML(s.course)}</td>
            <td><span class="status">Active</span></td>
        </tr>
    `).join("") || `<tr><td colspan="4">No student records found.</td></tr>`;

    if (typeof Chart !== "undefined") {
        const ctx = $("studentChart");

        if (chart) chart.destroy();

        chart = new Chart(ctx, {
            type: "doughnut",
            data: {
                labels: ["Students", "Faculty"],
                datasets: [{
                    data: [data.students, data.faculty],
                    backgroundColor: ["#8b5cf6", "#38d9e8"],
                    borderWidth: 0
                }]
            },
            options: {
                responsive: true,
                plugins: {
                    legend: {
                        labels: { color: "#aab3ce" }
                    }
                }
            }
        });
    }
}

// ADD STUDENT
$("studentForm").addEventListener("submit", async function (e) {
    e.preventDefault();

    const student = {
        name: $("sName").value.trim(),
        roll: $("sRoll").value.trim(),
        email: $("sEmail").value.trim(),
        course: $("sCourse").value
    };

    try {
        await api("/api/students", {
            method: "POST",
            body: JSON.stringify(student)
        });

        alert("Student successfully saved in MongoDB!");

        this.reset();
        closeModal();

        await loadStudents();
        await loadFees();
        await renderStudents();
        await renderDashboard();

    } catch (err) {
        alert(err.message);
    }
});

// DISPLAY STUDENTS
function renderStudentRows() {
    const search = $("studentSearch").value.toLowerCase();

    const filtered = students.filter(s =>
        [s.name, s.roll, s.email, s.course]
            .some(value => value.toLowerCase().includes(search))
    );

    $("studentTable").innerHTML = filtered.map(s => `
        <tr>
            <td>${escapeHTML(s.name)}</td>
            <td>${escapeHTML(s.roll)}</td>
            <td>${escapeHTML(s.email)}</td>
            <td>${escapeHTML(s.course)}</td>
            <td>
                <button class="action-btn" data-delete-student="${s._id}">
                    Delete
                </button>
            </td>
        </tr>
    `).join("") || `<tr><td colspan="5">No students found.</td></tr>`;
}

async function renderStudents() {
    await loadStudents();
    renderStudentRows();
}

$("studentSearch").addEventListener("input", renderStudentRows);

// DELETE STUDENT
$("studentTable").addEventListener("click", async function (e) {
    const button = e.target.closest("[data-delete-student]");
    if (!button) return;

    if (!confirm("Are you sure you want to delete this student?")) return;

    try {
        await api("/api/students/" + button.dataset.deleteStudent, {
            method: "DELETE"
        });

        alert("Student deleted successfully!");

        await loadStudents();
        await loadFees();
        await renderStudents();
        await renderDashboard();

    } catch (err) {
        alert(err.message);
    }
});

// FACULTY
async function renderFaculty() {
    await loadFaculty();

    $("facultyGrid").innerHTML = faculty.map((f, i) => `
        <div class="faculty-card">
            <div class="faculty-avatar">${i % 2 ? "👩‍🏫" : "👨‍🏫"}</div>
            <h3>${escapeHTML(f.name)}</h3>
            <p>${escapeHTML(f.subject)}</p>
            <p>${escapeHTML(f.email || "Email not provided")}</p>
            <br>
            <button class="action-btn" data-delete-faculty="${f._id}">
                Remove Faculty
            </button>
        </div>
    `).join("") || "<p>No faculty records yet.</p>";
}

$("addFacultyBtn").addEventListener("click", async () => {
    const name = prompt("Enter faculty name:");
    if (!name || !name.trim()) return;

    const subject = prompt("Enter faculty subject:");
    if (!subject || !subject.trim()) return;

    const email = prompt("Enter faculty email (optional):") || "";

    try {
        await api("/api/faculty", {
            method: "POST",
            body: JSON.stringify({ name, subject, email })
        });

        await renderFaculty();
        await renderDashboard();

        alert("Faculty added successfully!");

    } catch (err) {
        alert(err.message);
    }
});

$("facultyGrid").addEventListener("click", async e => {
    const button = e.target.closest("[data-delete-faculty]");
    if (!button) return;

    if (!confirm("Delete this faculty member?")) return;

    try {
        await api("/api/faculty/" + button.dataset.deleteFaculty, {
            method: "DELETE"
        });

        await renderFaculty();
        await renderDashboard();

    } catch (err) {
        alert(err.message);
    }
});

// ATTENDANCE
$("attendanceDate").value = new Date().toISOString().slice(0, 10);

async function renderAttendance() {
    await loadStudents();

    const date = $("attendanceDate").value;
    const records = await api("/api/attendance?date=" + date);

    const recordMap = new Map(
        records.map(r => [r.studentId?._id, r.status])
    );

    $("attendanceTable").innerHTML = students.map(s => `
        <tr>
            <td>${escapeHTML(s.name)}</td>
            <td>${escapeHTML(s.roll)}</td>
            <td>
                <select data-attendance="${s._id}">
                    <option value="Present" ${recordMap.get(s._id) === "Present" ? "selected" : ""}>Present</option>
                    <option value="Absent" ${recordMap.get(s._id) === "Absent" ? "selected" : ""}>Absent</option>
                </select>
            </td>
        </tr>
    `).join("") || `<tr><td colspan="3">Add students first.</td></tr>`;
}

$("attendanceDate").addEventListener("change", () => {
    renderAttendance().catch(err => alert(err.message));
});

$("saveAttendanceBtn").addEventListener("click", async () => {
    const records = Array.from(
        document.querySelectorAll("[data-attendance]")
    ).map(el => ({
        studentId: el.dataset.attendance,
        status: el.value
    }));

    try {
        await api("/api/attendance", {
            method: "POST",
            body: JSON.stringify({
                date: $("attendanceDate").value,
                records
            })
        });

        alert("Attendance saved in MongoDB!");

        await renderDashboard();

    } catch (err) {
        alert(err.message);
    }
});

// FEES
async function renderFees() {
    await loadFees();

    let collected = 0;
    let pending = 0;

    $("feesTable").innerHTML = fees.map(f => {
        const name = f.studentId?.name || "Deleted Student";
        const roll = f.studentId?.roll || "";
        const paid = f.status === "Paid";

        if (paid) collected += f.amount;
        else pending += f.amount;

        return `
            <tr>
                <td>${escapeHTML(name)}<br>${escapeHTML(roll)}</td>
                <td>₹${Number(f.amount).toLocaleString("en-IN")}</td>
                <td><span class="status ${paid ? "" : "danger"}">${f.status}</span></td>
                <td>
                    <button class="action-btn" data-fee="${f._id}" data-status="${paid ? "Pending" : "Paid"}">
                        Mark ${paid ? "Pending" : "Paid"}
                    </button>
                </td>
            </tr>
        `;
    }).join("") || `<tr><td colspan="4">No fee records found.</td></tr>`;

    $("collected").textContent = "₹" + collected.toLocaleString("en-IN");
    $("pending").textContent = "₹" + pending.toLocaleString("en-IN");
}

$("feesTable").addEventListener("click", async e => {
    const button = e.target.closest("[data-fee]");
    if (!button) return;

    try {
        await api("/api/fees/" + button.dataset.fee, {
            method: "PUT",
            body: JSON.stringify({ status: button.dataset.status })
        });

        await renderFees();
        await renderDashboard();

    } catch (err) {
        alert(err.message);
    }
});

// NOTICE BOARD
async function renderNotices() {
    await loadNotices();

    $("noticeGrid").innerHTML = notices.map(n => `
        <div class="notice-card">
            <span class="notice-date">📅 ${escapeHTML(n.date)}</span>
            <h3>${escapeHTML(n.title)}</h3>
            <p>${escapeHTML(n.description)}</p>
            <br>
            <button class="action-btn" data-delete-notice="${n._id}">
                Delete Notice
            </button>
        </div>
    `).join("") || "<p>No announcements available.</p>";
}

$("addNoticeBtn").addEventListener("click", async () => {
    const title = prompt("Enter notice title:");
    if (!title || !title.trim()) return;

    const description = prompt("Enter notice description:");
    if (!description || !description.trim()) return;

    try {
        await api("/api/notices", {
            method: "POST",
            body: JSON.stringify({ title, description })
        });

        await renderNotices();
        alert("New notice published!");

    } catch (err) {
        alert(err.message);
    }
});

$("noticeGrid").addEventListener("click", async e => {
    const button = e.target.closest("[data-delete-notice]");
    if (!button) return;

    if (!confirm("Delete this notice?")) return;

    try {
        await api("/api/notices/" + button.dataset.deleteNotice, {
            method: "DELETE"
        });

        await renderNotices();

    } catch (err) {
        alert(err.message);
    }
});

// DARK / LIGHT THEME
if (localStorage.getItem("eduTheme") === "light") {
    document.body.classList.add("light");
}

$("themeBtn").addEventListener("click", () => {
    document.body.classList.toggle("light");

    localStorage.setItem(
        "eduTheme",
        document.body.classList.contains("light") ? "light" : "dark"
    );
});

// INITIALIZE
checkLogin();
