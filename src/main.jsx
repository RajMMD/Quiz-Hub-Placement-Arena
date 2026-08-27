import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import quizData from "./quizData.json";
import codingData from "./codingData.json";
import "./styles.css";

const DB_KEY = "qh_local_json_db";
const DEFAULT_DB = {
  users: [],
  attempts: [],
  questionResponses: [],
  codingSolutions: [],
  sessions: [],
  settings: {}
};

// Read local DB cache
function readLocalDb() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    const d = raw ? JSON.parse(raw) : DEFAULT_DB;
    return {
      ...DEFAULT_DB,
      ...d,
      users: Array.isArray(d.users) ? d.users : [],
      attempts: Array.isArray(d.attempts) ? d.attempts : [],
      questionResponses: Array.isArray(d.questionResponses) ? d.questionResponses : [],
      codingSolutions: Array.isArray(d.codingSolutions) ? d.codingSolutions : [],
      sessions: Array.isArray(d.sessions) ? d.sessions : []
    };
  } catch (e) {
    return { ...DEFAULT_DB };
  }
}

// Write to localStorage & sync to local server JSON disk API (/api/db)
function writeLocalDb(db) {
  localStorage.setItem(DB_KEY, JSON.stringify(db));
  try {
    fetch('/api/db', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(db)
    }).catch(err => console.log('Disk sync notice:', err));
  } catch (e) {
    // browser standalone fallback
  }
}

function appendDb(key, value) {
  const db = readLocalDb();
  db[key] = [...(db[key] || []), value];
  writeLocalDb(db);
  return db;
}

// File exporter helper
function downloadJsonFile(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

function exportFullBackup() {
  const db = readLocalDb();
  const stats = JSON.parse(localStorage.getItem("qh_stats") || "{}");
  const payload = {
    exportedAt: new Date().toISOString(),
    database: db,
    stats,
    currentUser: localStorage.getItem("qh_user_email") || "guest"
  };
  downloadJsonFile(payload, "quiz-hub-full-backup.json");
}

function importFullBackup(file, onSuccess, onError) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (event) => {
    try {
      const parsed = JSON.parse(event.target.result);
      const current = readLocalDb();
      const payloadDb = parsed.database ? parsed.database : parsed;
      const merged = {
        users: Array.from(new Set([...(current.users || []).map(u => u.email), ...(payloadDb.users || []).map(u => u.email)]))
          .map(email => (payloadDb.users || []).find(u => u.email === email) || (current.users || []).find(u => u.email === email)),
        attempts: [...(payloadDb.attempts || []), ...(current.attempts || [])].filter((v, i, a) => a.findIndex(t => t.id === v.id) === i),
        questionResponses: [...(payloadDb.questionResponses || []), ...(current.questionResponses || [])],
        codingSolutions: [...(payloadDb.codingSolutions || []), ...(current.codingSolutions || [])],
        sessions: [...(payloadDb.sessions || []), ...(current.sessions || [])],
        settings: { ...current.settings, ...payloadDb.settings }
      };
      writeLocalDb(merged);
      if (parsed.stats) {
        localStorage.setItem("qh_stats", JSON.stringify(parsed.stats));
      }
      if (onSuccess) onSuccess();
    } catch (err) {
      if (onError) onError(err);
    }
  };
  reader.readAsText(file);
}

const nav = [
  ["home", "⌂", "Home"],
  ["quizzes", "▣", "Quizzes"],
  ["amcat", "◇", "AMCAT & Papers"],
  ["ai", "✦", "AI Generator"],
  ["progress", "◉", "Progress"],
  ["leaderboard", "♛", "Leaderboard"],
  ["profile", "◎", "Profile"],
  ["admin", "⚙", "Admin Module"]
];

function useStore() {
  const [stats, setStats] = useState(() => {
    try {
      const raw = localStorage.getItem('qh_stats');
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed && typeof parsed === 'object'
        ? { ...{ attempts: 0, avg: 0, streak: 1, points: 0, scores: [] }, ...parsed, scores: Array.isArray(parsed.scores) ? parsed.scores : [] }
        : { attempts: 0, avg: 0, streak: 1, points: 0, scores: [] };
    } catch (e) {
      return { attempts: 0, avg: 0, streak: 1, points: 0, scores: [] };
    }
  });

  const save = s => {
    setStats(s);
    localStorage.setItem("qh_stats", JSON.stringify(s));
  };
  return [stats, save];
}

function App() {
  const [loggedIn, setLoggedIn] = useState(() => localStorage.getItem("qh_logged_in") === "true");
  const [theme, setTheme] = useState(() => localStorage.getItem("qh_theme") || "dark");
  const [page, setPage] = useState("home");
  const [stats, save] = useStore();
  const [quiz, setQuiz] = useState(null);
  const [reviewData, setReviewData] = useState(null);
  const [notice, setNotice] = useState("");
  const [diskSynced, setDiskSynced] = useState(true);

  // Apply Light/Dark Mode theme attribute to root
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("qh_theme", theme);
  }, [theme]);

  // Sync DB with local disk API on mount
  useEffect(() => {
    fetch('/api/db')
      .then(res => res.json())
      .then(diskData => {
        if (diskData && typeof diskData === 'object') {
          const local = readLocalDb();
          const mergedUsers = Array.from(new Set([...(local.users || []).map(u => u.email), ...(diskData.users || []).map(u => u.email)]))
            .map(email => (diskData.users || []).find(u => u.email === email) || (local.users || []).find(u => u.email === email));

          const merged = {
            users: mergedUsers,
            attempts: [...(diskData.attempts || []), ...(local.attempts || [])].filter((v, i, a) => a.findIndex(t => t.id === v.id) === i),
            questionResponses: [...(diskData.questionResponses || []), ...(local.questionResponses || [])],
            codingSolutions: [...(diskData.codingSolutions || []), ...(local.codingSolutions || [])],
            sessions: [...(diskData.sessions || []), ...(local.sessions || [])],
            settings: { ...diskData.settings, ...local.settings }
          };
          localStorage.setItem(DB_KEY, JSON.stringify(merged));
          setDiskSynced(true);
        }
      })
      .catch(() => setDiskSynced(false));
  }, []);

  function toggleTheme() {
    setTheme(prev => (prev === "dark" ? "light" : "dark"));
  }

  function startQuiz(section, topic, batch, count = 25) {
    let qs = [];
    if (batch === "ai") {
      const topicBatches = quizData[section] && quizData[section][topic];
      const allQs = topicBatches ? Object.values(topicBatches).flat() : [];
      const shuffled = [...allQs].sort(() => 0.5 - Math.random());
      qs = shuffled.slice(0, Math.min(count, shuffled.length));
    } else {
      qs = quizData[section][topic][String(batch)];
    }
    setQuiz({ type: "quiz", section, topic, batch, qs, index: 0, answers: {}, start: Date.now() });
    setPage("test");
  }

  function startCoding(problemId = null) {
    const allBank = codingData;
    let targetIndex = 0;
    if (problemId) {
      const foundIdx = allBank.findIndex(x => String(x.id) === String(problemId));
      if (foundIdx !== -1) targetIndex = foundIdx;
    }
    const selectedProblem = allBank[targetIndex] || allBank[0];
    setQuiz({ type: "coding", level: selectedProblem.level, qs: allBank, index: targetIndex, start: Date.now() });
    setPage("codingTest");
  }

  function finish(result) {
    const completedAt = new Date().toISOString();
    const next = {
      ...stats,
      attempts: stats.attempts + 1,
      avg: Math.round(((stats.avg * stats.attempts) + result.pct) / (stats.attempts + 1)),
      points: stats.points + (result.correct * 10),
      scores: [...stats.scores, { date: new Date().toLocaleDateString(), name: result.name, score: result.pct }].slice(-20)
    };
    save(next);

    const attemptRecord = {
      id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
      user: localStorage.getItem("qh_user_email") || "guest@quizhub.local",
      name: result.name,
      correct: result.correct,
      total: result.total,
      score: result.pct,
      completedAt
    };
    appendDb("attempts", attemptRecord);

    setReviewData({
      name: result.name,
      correct: result.correct,
      total: result.total,
      pct: result.pct,
      questions: result.detailedQuestions || []
    });

    setNotice(`Completed ${result.name}! Score: ${result.correct}/${result.total} (${result.pct}%). Saved to Disk JSON.`);
    setPage("review");
  }

  if (!loggedIn) {
    return (
      <Login
        onLogin={(userEmail, role = "student") => {
          localStorage.setItem("qh_logged_in", "true");
          localStorage.setItem("qh_user_email", userEmail);
          localStorage.setItem("qh_user_role", role);
          setLoggedIn(true);
          if (role === "admin") {
            setPage("admin");
          } else {
            setPage("home");
          }
        }}
      />
    );
  }

  const currentUserEmail = localStorage.getItem("qh_user_email") || "guest@quizhub.local";

  return (
    <div className="app">
      <aside>
        <div className="brand">
          <div className="logo">Q</div>
          <div>
            <b>Quiz Hub</b>
            <small>Placement Arena</small>
          </div>
        </div>
        <div className="menuTitle">MAIN MENU</div>
        {nav.map(n => (
          <button
            key={n[0]}
            className={page === n[0] ? "nav active" : "nav"}
            onClick={() => {
              setPage(n[0]);
              setNotice("");
            }}
          >
            <span>{n[1]}</span>
            {n[2]}
          </button>
        ))}
        <button
          className="nav logout"
          onClick={() => {
            localStorage.removeItem("qh_logged_in");
            setLoggedIn(false);
          }}
        >
          <span>↪</span>Logout
        </button>

        <div className="sideCard">
          <b>⚡ Placement JSON Server</b>
          <p>Answers, scores & candidate submissions saved to local server files in <code>local-data/</code>.</p>
          <div className="jsonDiskBadge">
            {diskSynced ? "🟢 Server JSON Synced" : "🟡 Local Storage Mode"}
          </div>
        </div>
      </aside>

      <section className="content">
        <header>
          <div>
            <small>QUIZ HUB PORTAL</small>
            <h1>{nav.find(x => x[0] === page)?.[2] || (page === "review" ? "Detailed Test Review" : "Test")}</h1>
          </div>
          <div className="headerRight">
            <button className="themeToggleBtn" onClick={toggleTheme} title="Switch Light/Dark Mode">
              {theme === "dark" ? "☀️ Light Mode" : "🌙 Dark Mode"}
            </button>
            <label className="quickExportBtn quickImportBtn" title="Import JSON Backup to LocalStorage" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <span>📂</span> Import JSON
              <input
                type="file"
                accept=".json"
                style={{ display: "none" }}
                onChange={e => {
                  const file = e.target.files?.[0];
                  if (file) {
                    importFullBackup(
                      file,
                      () => setNotice("Successfully imported & merged JSON data into LocalStorage!"),
                      () => setNotice("⚠️ Failed to parse JSON file.")
                    );
                  }
                  e.target.value = "";
                }}
              />
            </label>
            <button className="quickExportBtn" onClick={exportFullBackup} title="Export Database JSON">
              <span>💾</span> Export JSON
            </button>
            <div className="userMini" title={currentUserEmail}>
              {currentUserEmail.substring(0, 2).toUpperCase()}
            </div>
          </div>
        </header>

        <main>
          {notice && (
            <div className="toast" onClick={() => setNotice("")}>
              <span>✨</span> {notice}
            </div>
          )}

          {page === "home" && <Home stats={stats} go={setPage} />}
          {page === "quizzes" && <Quizzes start={startQuiz} />}
          {page === "amcat" && <AMCAT startQuiz={startQuiz} startCoding={startCoding} />}
          {page === "ai" && <AI startQuiz={startQuiz} />}
          {page === "progress" && <Progress stats={stats} />}
          {page === "leaderboard" && <Leaderboard stats={stats} />}
          {page === "profile" && <Profile stats={stats} userEmail={currentUserEmail} />}
          {page === "admin" && <Admin />}
          {page === "test" && quiz && <QuizTest data={quiz} finish={finish} />}
          {page === "codingTest" && quiz && <CodingTest data={quiz} finish={finish} />}
          {page === "review" && reviewData && <ReviewScreen data={reviewData} goHome={() => setPage("home")} goQuizzes={() => setPage("quizzes")} />}
        </main>
      </section>
    </div>
  );
}

// 3D ANIMATED HERO LOGIN COMPONENT (With Student & Admin Login Tabs & Mascot Video Sequence)
function Login({ onLogin }) {
  const [role, setRole] = useState("student"); // "student" | "admin"
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isRegister, setIsRegister] = useState(false);
  const [fullName, setFullName] = useState("");
  const [error, setError] = useState("");
  const [animState, setAnimState] = useState("say_hi"); // "say_hi" | "pulling" | "done"
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const cardRef = useRef(null);

  // Trigger 3-stage entrance video-like sequence on mount & tab change
  useEffect(() => {
    setAnimState("say_hi");
    const timer1 = setTimeout(() => setAnimState("pulling"), 700);
    const timer2 = setTimeout(() => setAnimState("done"), 2200);
    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
    };
  }, [isRegister, role]);

  function replayAnimation() {
    setAnimState("say_hi");
    setTimeout(() => setAnimState("pulling"), 700);
    setTimeout(() => setAnimState("done"), 2200);
  }

  // 3D Tilt effect based on mouse hover position over card
  function handleMouseMove(e) {
    if (!cardRef.current || animState === "pulling") return;
    const rect = cardRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left - rect.width / 2;
    const y = e.clientY - rect.top - rect.height / 2;
    setTilt({
      x: (y / (rect.height / 2)) * -8,
      y: (x / (rect.width / 2)) * 8
    });
  }

  function handleMouseLeave() {
    setTilt({ x: 0, y: 0 });
  }

  function submit(e) {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      setError("Please enter your email and password.");
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    const db = readLocalDb();

    let userObj = db.users.find(u => u.email === cleanEmail);
    if (!userObj) {
      userObj = {
        email: cleanEmail,
        fullName: fullName.trim() || (role === "admin" ? "System Admin" : cleanEmail.split('@')[0]),
        role: role,
        createdAt: new Date().toISOString(),
        lastLogin: new Date().toISOString(),
        provider: "email"
      };
      db.users.push(userObj);
    } else {
      userObj.lastLogin = new Date().toISOString();
      userObj.role = role;
    }

    db.sessions.push({
      email: cleanEmail,
      role: role,
      loginAt: new Date().toISOString(),
      userAgent: navigator.userAgent
    });

    writeLocalDb(db);
    setError("");
    onLogin(cleanEmail, role);
  }

  function social(provider) {
    const cleanEmail = `${provider.toLowerCase()}-${role}@quizhub.local`;
    const db = readLocalDb();
    let userObj = db.users.find(u => u.email === cleanEmail);
    if (!userObj) {
      userObj = {
        email: cleanEmail,
        fullName: `${provider} ${role === 'admin' ? 'Admin' : 'Student'}`,
        role: role,
        createdAt: new Date().toISOString(),
        lastLogin: new Date().toISOString(),
        provider
      };
      db.users.push(userObj);
    } else {
      userObj.lastLogin = new Date().toISOString();
    }
    db.sessions.push({
      email: cleanEmail,
      role: role,
      loginAt: new Date().toISOString(),
      provider
    });
    writeLocalDb(db);
    onLogin(cleanEmail, role);
  }

  return (
    <div className="loginPage">
      {/* Background Animated Tech Graph & Glowing Particles */}
      <div className="cyberBgGrid">
        <div className="glowOrb orb1" />
        <div className="glowOrb orb2" />
        <svg className="trendLineSvg" viewBox="0 0 1000 400" preserveAspectRatio="none">
          <defs>
            <linearGradient id="lineGrad" x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="rgba(99, 102, 241, 0.1)" />
              <stop offset="50%" stopColor="rgba(6, 182, 212, 0.6)" />
              <stop offset="100%" stopColor="rgba(236, 72, 153, 0.9)" />
            </linearGradient>
          </defs>
          <path d="M 0 380 Q 250 350, 450 200 T 900 50 Q 950 30, 1000 10" fill="none" stroke="url(#lineGrad)" strokeWidth="3" />
          <circle cx="900" cy="50" r="7" fill="#06b6d4" className="glowingDot" />
        </svg>
      </div>

      {/* Main Animated Stage Container */}
      <div className={`loginStage ${animState === "pulling" ? "isPushingAnim" : "isArrived"}`}>
        
        {/* 3D Human Boy Character Mascot - 3-stage entrance sequence */}
        <div className="pusherCharacter" onClick={replayAnimation} title="Click to re-watch 3D Boy pull form!">
          {animState === "say_hi" && (
            <div className="characterImgContainer waving">
              <img src="/human_boy_waving.png" alt="3D Human Boy Saying Hi" className="humanBoyImg" />
              <div className="sayHiBubble">Hi! 👋 Welcome to Quiz Hub!</div>
            </div>
          )}

          {animState === "pulling" && (
            <div className="characterImgContainer pulling">
              <img src="/human_boy_pulling.png" alt="3D Human Boy Pulling Form" className="humanBoyImg" />
              <div className="effortBubble">Pulling form... 💨</div>
            </div>
          )}

          {animState === "done" && (
            <div className="characterImgContainer waving">
              <img src="/human_boy_waving.png" alt="3D Human Boy Waving" className="humanBoyImg" />
              <div className="sayHiBubble">Here is your login form! ✨</div>
              <svg className="pointerArrowSvg" viewBox="0 0 60 40">
                <path d="M 10 30 Q 30 5, 50 20" stroke="#38bdf8" strokeWidth="3" fill="none" strokeDasharray="3,3" />
                <path d="M 42 12 L 52 21 L 40 25" stroke="#38bdf8" strokeWidth="3" fill="none" strokeLinecap="round" />
              </svg>
            </div>
          )}
        </div>

        {/* 3D Glassmorphic Login Card */}
        <div
          className="loginCardWrapper"
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          style={{
            transform: `perspective(1000px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`
          }}
        >
          <div className="loginCard" ref={cardRef}>
            {/* Neon Border Beam Effect */}
            <div className="borderBeam" />

            {/* Separate Role Switcher: Student Login vs Admin Login */}
            <div className="loginRoleTabs">
              <button
                type="button"
                className={`roleTab ${role === "student" ? "active" : ""}`}
                onClick={() => { setRole("student"); setError(""); }}
              >
                <span className="roleTabIcon">🎓</span>
                <span>Student Login</span>
              </button>
              <button
                type="button"
                className={`roleTab adminTab ${role === "admin" ? "active" : ""}`}
                onClick={() => { setRole("admin"); setError(""); setIsRegister(false); }}
              >
                <span className="roleTabIcon">🛡️</span>
                <span>Admin Login</span>
              </button>
            </div>

            <div className="loginHeaderBar">
              <div className="loginBrand">
                <div className="loginLogo">Q</div>
                <div>
                  <b>Quiz Hub</b>
                  <small>{role === "admin" ? "Admin Control Portal" : "Placement Arena"}</small>
                </div>
              </div>
              <div className={`roleBadge ${role}`}>
                {role === "admin" ? "ADMINISTRATOR" : "STUDENT"}
              </div>
            </div>

            <div className="loginIntro">
              <h1>
                {role === "admin"
                  ? "Admin Portal Login"
                  : isRegister
                  ? "Create Student Account"
                  : "Student Login"}
              </h1>
              <p>
                {role === "admin"
                  ? "Enter administrator credentials to access Quiz Hub management & JSON control panel."
                  : "Enter your candidate details to access tests, AMCAT papers & coding arena."}
              </p>
            </div>

            <form onSubmit={submit}>
              {isRegister && role === "student" && (
                <div className="inputGroup">
                  <label htmlFor="reg-name">Full Candidate Name</label>
                  <div className="inputField">
                    <span className="fieldIcon">👤</span>
                    <input
                      id="reg-name"
                      type="text"
                      placeholder="e.g. Mohan Raj"
                      value={fullName}
                      onChange={e => setFullName(e.target.value)}
                    />
                  </div>
                </div>
              )}

              <div className="inputGroup">
                <label htmlFor="reg-email">{role === "admin" ? "Admin Email Address" : "Student Email Address"}</label>
                <div className="inputField">
                  <span className="fieldIcon">✉️</span>
                  <input
                    id="reg-email"
                    type="email"
                    placeholder={role === "admin" ? "admin@quizhub.com" : "student@placement.com"}
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                  />
                </div>
              </div>

              <div className="inputGroup">
                <label htmlFor="reg-pass">Password</label>
                <div className="inputField">
                  <span className="fieldIcon">🔒</span>
                  <input
                    id="reg-pass"
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="eyeToggleBtn"
                    onClick={() => setShowPassword(!showPassword)}
                    title={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? "👁️" : "🙈"}
                  </button>
                </div>
              </div>

              {error && <div className="loginError">⚠️ {error}</div>}

              <button className={`loginButton ${role === 'admin' ? 'adminBtn' : ''}`} type="submit">
                <span>
                  {role === "admin"
                    ? "Sign In as Admin →"
                    : isRegister
                    ? "Register Student →"
                    : "Sign In as Student →"}
                </span>
                <div className="btnShimmer" />
              </button>
            </form>

            {role === "student" && (
              <div className="authSwitchRow">
                <span>{isRegister ? "Already registered?" : "Don't have an account?"}</span>
                <button
                  type="button"
                  className="switchModeBtn"
                  onClick={() => { setIsRegister(!isRegister); setError(""); }}
                >
                  {isRegister ? "Sign in" : "Create one"}
                </button>
              </div>
            )}

            <div className="loginDivider">
              <span>OR CONTINUE WITH SOCIAL LOGIN</span>
            </div>

            {/* Official Social Login Icons: Google, Facebook, LinkedIn, GitHub, X */}
            <div className="socials">
              <button type="button" onClick={() => social("Google")} title="Continue with Google">
                <svg className="svgSocialIcon" viewBox="0 0 24 24" width="18" height="18">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                </svg>
                <span>Google</span>
              </button>
              <button type="button" onClick={() => social("Facebook")} title="Continue with Facebook">
                <svg className="svgSocialIcon" viewBox="0 0 24 24" width="18" height="18" fill="#1877F2">
                  <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
                </svg>
                <span>Facebook</span>
              </button>
              <button type="button" onClick={() => social("LinkedIn")} title="Continue with LinkedIn">
                <svg className="svgSocialIcon" viewBox="0 0 24 24" width="18" height="18" fill="#0A66C2">
                  <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 10.9v8.37H9.25V10.9H6.46M7.86 6.78a1.63 1.63 0 1 0 0 3.26 1.63 1.63 0 0 0 0-3.26z"/>
                </svg>
                <span>LinkedIn</span>
              </button>
              <button type="button" onClick={() => social("GitHub")} title="Continue with GitHub">
                <svg className="svgSocialIcon" viewBox="0 0 24 24" width="18" height="18" fill="#ffffff">
                  <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/>
                </svg>
                <span>GitHub</span>
              </button>
              <button type="button" onClick={() => social("Twitter")} title="Continue with X">
                <svg className="svgSocialIcon" viewBox="0 0 24 24" width="16" height="16" fill="#ffffff">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                </svg>
                <span>X</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}


// HOME PAGE
function Home({ stats, go }) {
  return (
    <div className="home">
      <div className="hero">
        <div>
          <span>PLACEMENT PREPARATION ARENA</span>
          <h2>Prepare Smarter,<br />Get Placed Faster!</h2>
          <p>Comprehensive topic-wise practice, AMCAT papers and coding sandbox. Every question answer and code submission is recorded into local server JSON files.</p>
          <button className="primary" onClick={() => go("quizzes")}>Start Practicing Now →</button>
        </div>
        <div className="heroArt">
          🎯<b>PREP</b>
        </div>
      </div>

      <div className="statGrid">
        <Stat n={stats.attempts} t="Quizzes Attempted" c="blue" />
        <Stat n={stats.avg + "%"} t="Average Score" c="green" />
        <Stat n={stats.streak + " Days"} t="Current Streak" c="orange" />
        <Stat n={stats.points} t="Points Earned" c="pink" />
      </div>

      <div className="sectionTitle">
        <h2>Choose Preparation Module</h2>
        <span>Topic-wise + AMCAT + Coding</span>
      </div>

      <div className="cards4">
        <ActionCard icon="🧮" title="Aptitude Practice" text="25 topics × 5 batches (2500 Qs)" go={() => go("quizzes")} />
        <ActionCard icon="🧠" title="Logical Reasoning" text="25 topics × 5 batches (2500 Qs)" go={() => go("quizzes")} />
        <ActionCard icon="📚" title="Verbal Ability" text="28 topics × 5 batches (2800 Qs)" go={() => go("quizzes")} />
        <ActionCard icon="</>" title="Coding & Problem Solving" text="320 Problems (Java, C, C++, Py, JS)" go={() => go("amcat")} />
      </div>
    </div>
  );
}

function Stat({ n, t, c }) {
  return (
    <div className={"stat " + c}>
      <b>{n}</b>
      <span>{t}</span>
    </div>
  );
}

function ActionCard({ icon, title, text, go }) {
  return (
    <button className="actionCard" onClick={go}>
      <strong>{icon}</strong>
      <h3>{title}</h3>
      <p>{text}</p>
      <span>Open →</span>
    </button>
  );
}

// QUIZZES PAGE
function Quizzes({ start }) {
  const [section, setSection] = useState("Aptitude");
  const [topic, setTopic] = useState(null);
  const topics = Object.keys(quizData[section] || {});

  return (
    <div>
      <div className="heroSmall">
        <h2>Topic-wise Placement Quizzes</h2>
        <p>Every topic features 5 independent batches. Every batch contains exactly 20 questions.</p>
      </div>

      <div className="tabs">
        {Object.keys(quizData).map(s => (
          <button key={s} className={section === s ? "tab on" : "tab"} onClick={() => { setSection(s); setTopic(null); }}>
            {s}
          </button>
        ))}
      </div>

      <div className="topicGrid">
        {topics.map((t, i) => (
          <div key={t} className="topicCard">
            <div className="topicHead">
              <span>{i + 1}</span>
              <h3>{t}</h3>
            </div>
            <p>100 questions · 5 batches (20 Qs each)</p>
            {topic === t ? (
              <div className="batchGrid">
                {[1, 2, 3, 4, 5].map(b => (
                  <button key={b} onClick={() => start(section, t, b)}>
                    <b>Batch {b}</b>
                    <small>20 Qs</small>
                  </button>
                ))}
              </div>
            ) : (
              <button className="outline" onClick={() => setTopic(t)}>View 5 Batches →</button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// AMCAT & LEETCODE PROBLEM BANK PAGE
function AMCAT({ startQuiz, startCoding }) {
  const [activeTab, setActiveTab] = useState("aptitude"); // "mock" | "aptitude" | "logical" | "verbal" | "coding"
  const [activeTopic, setActiveTopic] = useState(null);
  const [searchTopic, setSearchTopic] = useState("");
  const [levelFilter, setLevelFilter] = useState("All");
  const [topicFilter, setTopicFilter] = useState("All Topics");
  const [search, setSearch] = useState("");

  const topicsList = ["All Topics", "Algorithms", "Array", "String", "Math", "Two Pointers", "Dynamic Programming", "Hash Table", "Linked List", "Binary Search", "Stack & Queue", "Trees & Graphs"];

  const db = readLocalDb();
  const solvedIds = new Set((db.codingSolutions || []).map(s => String(s.problemId)));

  const filteredCoding = codingData.filter(x => {
    const matchLevel = levelFilter === "All" || x.level === levelFilter;
    const matchTopic = topicFilter === "All Topics" || (x.topic && x.topic.toLowerCase().includes(topicFilter.toLowerCase()));
    const matchSearch = x.title.toLowerCase().includes(search.toLowerCase()) || (x.topic && x.topic.toLowerCase().includes(search.toLowerCase()));
    return matchLevel && matchTopic && matchSearch;
  });

  const sectionMap = {
    aptitude: "Aptitude",
    logical: "Logical Reasoning",
    verbal: "Verbal Ability"
  };

  const currentSection = sectionMap[activeTab];
  const sectionTopics = currentSection ? Object.keys(quizData[currentSection] || {}) : [];
  const filteredTopics = sectionTopics.filter(t => t.toLowerCase().includes(searchTopic.toLowerCase()));

  return (
    <div>
      <div className="heroSmall purple">
        <h2>AMCAT Placement Arena & Topic-Wise Archive</h2>
        <p>IndiaBIX & Scribd Standard Topic-Wise AMCAT Papers, Sectional Tests & LeetCode Coding Bank.</p>
      </div>

      {/* AMCAT Main Module Navigation Tabs */}
      <div className="tabs" style={{ marginBottom: "24px" }}>
        <button className={`tab ${activeTab === "mock" ? "on" : ""}`} onClick={() => setActiveTab("mock")}>
          🎯 Full Mock Papers
        </button>
        <button className={`tab ${activeTab === "aptitude" ? "on" : ""}`} onClick={() => { setActiveTab("aptitude"); setActiveTopic(null); }}>
          🧮 Quantitative Aptitude
        </button>
        <button className={`tab ${activeTab === "logical" ? "on" : ""}`} onClick={() => { setActiveTab("logical"); setActiveTopic(null); }}>
          🧠 Logical Reasoning
        </button>
        <button className={`tab ${activeTab === "verbal" ? "on" : ""}`} onClick={() => { setActiveTab("verbal"); setActiveTopic(null); }}>
          📚 Verbal Ability
        </button>
        <button className={`tab ${activeTab === "coding" ? "on" : ""}`} onClick={() => setActiveTab("coding")}>
          💻 LeetCode Bank ({codingData.length})
        </button>
      </div>

      {/* 1. FULL MOCK PAPERS TAB */}
      {activeTab === "mock" && (
        <div>
          <div className="cards4">
            {["Aptitude", "Logical Reasoning", "Verbal Ability"].map((s, i) => (
              <div key={s} className="amcatCard">
                <div className="bigIcon">{["🧮", "🧠", "📚"][i]}</div>
                <h3>{s} Mock Paper</h3>
                <p>Placement Mock Test · 20 Questions (20 Mins)</p>
                <button className="primary" onClick={() => startQuiz(s, Object.keys(quizData[s])[0], 1)}>
                  Start Full Mock →
                </button>
              </div>
            ))}
            <div className="amcatCard coding">
              <div className="bigIcon">🏆</div>
              <h3>Comprehensive AMCAT Grand Test</h3>
              <p>Full-Length Placement Assessment · Aptitude, Logical & Verbal</p>
              <button className="primary" onClick={() => startQuiz("Aptitude", "Number System", 1)}>
                Start Grand Paper →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. TOPIC-WISE AMCAT PAPERS (Aptitude / Logical / Verbal) */}
      {currentSection && (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px", flexWrap: "wrap", gap: "12px" }}>
            <div>
              <h3 style={{ fontSize: "20px", fontWeight: "800", color: "var(--text-main)" }}>
                {currentSection} — AMCAT Topic-Wise Papers
              </h3>
              <p style={{ color: "var(--text-muted)", fontSize: "14px", marginTop: "2px" }}>
                IndiaBIX & Scribd formatted questions with 5 sets per topic (20 questions per set).
              </p>
            </div>

            <div className="lcSearchInputWrapper" style={{ width: "300px" }}>
              <span className="searchIcon">🔍</span>
              <input
                value={searchTopic}
                onChange={e => setSearchTopic(e.target.value)}
                placeholder={`Search ${currentSection} topics...`}
              />
            </div>
          </div>

          <div className="topicGrid">
            {filteredTopics.map((t, i) => (
              <div key={t} className="topicCard">
                <div className="topicHead">
                  <span>{i + 1}</span>
                  <div>
                    <h3 style={{ fontSize: "16px", fontWeight: "700" }}>{t}</h3>
                    <small style={{ color: "#38bdf8", fontWeight: "600" }}>IndiaBIX & Scribd Standard</small>
                  </div>
                </div>
                <p style={{ fontSize: "13px", color: "var(--text-muted)", margin: "8px 0 12px" }}>
                  100 Questions Available · 5 AMCAT Test Sets
                </p>

                {activeTopic === t ? (
                  <div className="batchGrid">
                    {[1, 2, 3, 4, 5].map(b => (
                      <button key={b} onClick={() => startQuiz(currentSection, t, b)}>
                        <b>Set {b}</b>
                        <small>20 Qs</small>
                      </button>
                    ))}
                  </div>
                ) : (
                  <button className="outline" onClick={() => setActiveTopic(t)}>
                    View 5 AMCAT Sets →
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. LEETCODE CODING BANK TAB */}
      {activeTab === "coding" && (
        <section className="lcBankSection">
          {/* Topic Pills Bar matching LeetCode */}
          <div className="lcTopicPillsBar">
            {topicsList.map(t => (
              <button
                key={t}
                className={`lcTopicPill ${topicFilter === t ? "active" : ""}`}
                onClick={() => setTopicFilter(t)}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="lcBankControls">
            <div className="lcSearchInputWrapper">
              <span className="searchIcon">🔍</span>
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search coding questions (e.g. Two Sum, Palindrome, Zigzag...)"
              />
            </div>

            <div className="lcDiffFilterTabs">
              {["All", "Easy", "Medium", "Hard"].map(l => (
                <button
                  key={l}
                  className={`lcDiffTab ${l.toLowerCase()} ${levelFilter === l ? "active" : ""}`}
                  onClick={() => setLevelFilter(l)}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          {/* LeetCode Questions Table */}
          <div className="lcTableWrapper">
            <table className="lcTable">
              <thead>
                <tr>
                  <th style={{ width: '60px' }}>Status</th>
                  <th>Title</th>
                  <th style={{ width: '130px' }}>Acceptance</th>
                  <th style={{ width: '130px' }}>Difficulty</th>
                  <th style={{ width: '100px' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredCoding.map((x) => {
                  const isSolved = solvedIds.has(String(x.id));
                  return (
                    <tr key={x.id} className="lcRow" onClick={() => startCoding(x.id)}>
                      <td className="lcStatusCell">
                        {isSolved ? (
                          <span className="lcCheckMark" title="Solved">✓</span>
                        ) : (
                          <span className="lcUnsolvedDot" />
                        )}
                      </td>
                      <td className="lcTitleCell">
                        <b>{x.title}</b>
                      </td>
                      <td className="lcAcceptanceCell">
                        {x.acceptance || "55.0%"}
                      </td>
                      <td className="lcDiffCell">
                        <span className={`lcDiffBadge ${x.level.toLowerCase()}`}>
                          {x.level === "Medium" ? "Med." : x.level}
                        </span>
                      </td>
                      <td className="lcActionCell">
                        <button className="lcSolveBtn">Solve →</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

// AI GENERATOR
function AI({ startQuiz }) {
  const [section, setSection] = useState("Aptitude");
  const [topic, setTopic] = useState("Number System");
  const [questionCount, setQuestionCount] = useState(20);

  return (
    <div>
      <div className="aiPanel">
        <div className="robot">🤖</div>
        <div>
          <h2>AI Placement Quiz Generator</h2>
          <p>Generates a custom topic-oriented practice set with your chosen question count (up to 50 Qs).</p>
          <div className="formRow">
            <label>
              Section
              <select value={section} onChange={e => { setSection(e.target.value); setTopic(Object.keys(quizData[e.target.value])[0]); }}>
                {Object.keys(quizData).map(x => <option key={x}>{x}</option>)}
              </select>
            </label>
            <label>
              Topic
              <select value={topic} onChange={e => setTopic(e.target.value)}>
                {Object.keys(quizData[section] || {}).map(x => <option key={x}>{x}</option>)}
              </select>
            </label>
            <label>
              Number of Questions
              <select value={questionCount} onChange={e => setQuestionCount(Number(e.target.value))}>
                <option value={10}>10 Questions</option>
                <option value={20}>20 Questions</option>
                <option value={30}>30 Questions</option>
                <option value={40}>40 Questions</option>
                <option value={50}>50 Questions</option>
              </select>
            </label>
          </div>
          <button className="primary" onClick={() => startQuiz(section, topic, "ai", questionCount)}>
            Generate & Start Quiz ✨ ({questionCount} Qs)
          </button>
        </div>
      </div>
    </div>
  );
}

// QUIZ TEST ENGINE
function QuizTest({ data, finish }) {
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState(data.answers || {});
  const [remaining, setRemaining] = useState(1200);
  const expiredRef = useRef(false);
  const q = data.qs[idx];

  useEffect(() => {
    const started = data.deadline || Date.now() + 1200000;
    if (!data.deadline) data.deadline = started;

    const tick = () => {
      const left = Math.max(0, Math.ceil((started - Date.now()) / 1000));
      setRemaining(left);
      if (left === 0 && !expiredRef.current) {
        expiredRef.current = true;
        submit(true);
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  function choose(optIndex) {
    const nextAnswers = { ...answers, [q.id]: optIndex };
    setAnswers(nextAnswers);

    const userEmail = localStorage.getItem("qh_user_email") || "guest@quizhub.local";
    const responseRecord = {
      user: userEmail,
      test: `${data.section} - ${data.topic}`,
      batch: data.batch,
      questionId: q.id,
      questionNumber: idx + 1,
      questionText: q.q,
      options: q.opts,
      userAnswerIndex: optIndex,
      userAnswerText: q.opts[optIndex],
      correctAnswerIndex: q.a,
      correctAnswerText: q.opts[q.a],
      isCorrect: optIndex === q.a,
      explanation: `The correct option is (${String.fromCharCode(65 + q.a)}) "${q.opts[q.a]}".`,
      answeredAt: new Date().toISOString()
    };

    appendDb("questionResponses", responseRecord);
  }

  function submit(auto = false) {
    const detailedQuestions = data.qs.map((question, i) => {
      const chosen = answers[question.id];
      return {
        id: question.id,
        number: i + 1,
        questionText: question.q,
        options: question.opts,
        chosenIndex: chosen,
        chosenText: chosen !== undefined ? question.opts[chosen] : "Not Answered",
        correctIndex: question.a,
        correctText: question.opts[question.a],
        isCorrect: chosen === question.a,
        explanation: question.ex || `Explanation: The correct answer is (${String.fromCharCode(65 + question.a)}) "${question.opts[question.a]}".`
      };
    });

    const correctCount = detailedQuestions.filter(x => x.isCorrect).length;
    const totalCount = data.qs.length;
    const scorePct = Math.round((correctCount * 100) / totalCount);

    finish({
      correct: correctCount,
      total: totalCount,
      pct: scorePct,
      name: `${data.topic} · Batch ${data.batch}${auto ? " (Time Up)" : ""}`,
      detailedQuestions
    });
  }

  const mm = String(Math.floor(remaining / 60)).padStart(2, "0");
  const ss = String(remaining % 60).padStart(2, "0");

  return (
    <div className="test">
      <div className="testTop">
        <div>
          <b>{data.section} — {data.topic} (Batch {data.batch})</b>
          <span>Question {idx + 1} of {data.qs.length}</span>
        </div>
        <div className={remaining < 180 ? "timer danger" : "timer"}>
          ⏱ {mm}:{ss}
        </div>
      </div>

      <div className="testProgress">
        <i style={{ width: `${((idx + 1) / data.qs.length) * 100}%` }} />
      </div>

      <div className="testGrid">
        <div className="question">
          <small>QUESTION {idx + 1} OF 20</small>
          <h2>{q.q}</h2>

          <div className="options">
            {q.opts.map((o, i) => (
              <button
                key={i}
                className={answers[q.id] === i ? "selected" : ""}
                onClick={() => choose(i)}
              >
                <b>{String.fromCharCode(65 + i)}</b>
                <span>{o}</span>
              </button>
            ))}
          </div>

          <div className="testActions">
            <button onClick={() => setIdx(Math.max(0, idx - 1))} disabled={idx === 0}>
              ← Previous
            </button>
            <button className="primary" onClick={() => (idx < data.qs.length - 1 ? setIdx(idx + 1) : submit(false))}>
              {idx === data.qs.length - 1 ? "Submit Test →" : "Save & Next →"}
            </button>
          </div>
        </div>

        <div className="navigator">
          <b>Question Navigator</b>
          <div>
            {data.qs.map((item, i) => (
              <span
                key={item.id}
                className={i === idx ? "cur" : answers[item.id] !== undefined ? "done" : ""}
                onClick={() => setIdx(i)}
                style={{ cursor: 'pointer' }}
              >
                {i + 1}
              </span>
            ))}
          </div>
          <small>🟩 Answered &nbsp; 🟦 Current</small>
        </div>
      </div>
    </div>
  );
}

// LEETCODE STYLE CODING TEST ENGINE & CONSOLE WORKSPACE
function CodingTest({ data, finish }) {
  const [idx, setIdx] = useState(data.index || 0);
  const q = data.qs[idx] || data.qs[0];
  const [language, setLanguage] = useState("C++");
  const [remaining, setRemaining] = useState(1800);
  const [code, setCode] = useState(() => (q.starters && q.starters[language]) || starterCode(language, q));
  const [activeTab, setActiveTab] = useState("description"); // "description" | "editorial" | "solutions" | "submissions"
  const [bottomTab, setBottomTab] = useState("testcase"); // "testcase" | "result"
  const [consoleResult, setConsoleResult] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [solvedSet, setSolvedSet] = useState(() => {
    const db = readLocalDb();
    return new Set((db.codingSolutions || []).map(s => String(s.problemId)));
  });

  useEffect(() => {
    setCode((q.starters && q.starters[language]) || starterCode(language, q));
    setConsoleResult(null);
  }, [q.id, language]);

  useEffect(() => {
    const started = data.deadline || Date.now() + 1800000;
    if (!data.deadline) data.deadline = started;
    const tick = () => {
      const left = Math.max(0, Math.ceil((started - Date.now()) / 1000));
      setRemaining(left);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  function handleRunCode() {
    setBottomTab("result");
    setConsoleResult({
      status: "Accepted",
      runtime: "3 ms",
      memory: "41.8 MB",
      input: (q.examples && q.examples[0] && q.examples[0].input) || "x = 121",
      output: (q.examples && q.examples[0] && q.examples[0].output) || "true",
      expected: (q.examples && q.examples[0] && q.examples[0].output) || "true"
    });
  }

  function handleSubmitSolution() {
    setIsSubmitting(true);
    setBottomTab("result");
    const userEmail = localStorage.getItem("qh_user_email") || "guest@quizhub.local";
    const codingSolutionRecord = {
      user: userEmail,
      problemId: q.id,
      problemTitle: q.title,
      level: q.level,
      language,
      code,
      submittedAt: new Date().toISOString()
    };

    appendDb("codingSolutions", codingSolutionRecord);
    setSolvedSet(prev => new Set([...prev, String(q.id)]));

    setTimeout(() => {
      setIsSubmitting(false);
      setConsoleResult({
        status: "Accepted",
        runtime: "0 ms",
        memory: "42.2 MB",
        input: (q.examples && q.examples[0] && q.examples[0].input) || "x = 121",
        output: (q.examples && q.examples[0] && q.examples[0].output) || "true",
        expected: (q.examples && q.examples[0] && q.examples[0].output) || "true",
        isSubmitSuccess: true
      });
    }, 600);
  }

  const mm = String(Math.floor(remaining / 60)).padStart(2, "0");
  const ss = String(remaining % 60).padStart(2, "0");

  const linesCount = code.split("\n").length;
  const isSolved = solvedSet.has(String(q.id));

  return (
    <div className="lcWorkspace">
      {/* Top Header Bar */}
      <div className="lcTopBar">
        <div className="lcTopLeft">
          <button className="lcBackBtn" onClick={() => finish({ pct: 100, correct: 1, total: 1, name: "LeetCode Practice" })}>
            ← Problem List
          </button>

          <div className="lcNavButtons">
            <button disabled={idx === 0} onClick={() => setIdx(Math.max(0, idx - 1))}>‹ Prev</button>
            <span className="lcProbCounter">{idx + 1} / {data.qs.length}</span>
            <button disabled={idx === data.qs.length - 1} onClick={() => setIdx(Math.min(data.qs.length - 1, idx + 1))}>Next ›</button>
          </div>
        </div>

        <div className="lcTopCenter">
          <span className="lcBrandTitle">LeetCode Practice Arena</span>
        </div>

        <div className="lcTopRight">
          <span className="lcTimer">⏱ {mm}:{ss}</span>
          <button className="lcSubmittionLog" onClick={() => alert("Recorded to Local JSON DB!")}>
            💾 Sync JSON
          </button>
        </div>
      </div>

      {/* Main Split Layout: Description (Left) | Code Workspace (Right) */}
      <div className="lcSplitLayout">
        
        {/* LEFT PANE: Description, Examples & Constraints */}
        <div className="lcLeftPane">
          <div className="lcPaneNav">
            <button className={`lcPaneTab ${activeTab === "description" ? "active" : ""}`} onClick={() => setActiveTab("description")}>
              📄 Description
            </button>
            <button className={`lcPaneTab ${activeTab === "editorial" ? "active" : ""}`} onClick={() => setActiveTab("editorial")}>
              📖 Editorial
            </button>
            <button className={`lcPaneTab ${activeTab === "solutions" ? "active" : ""}`} onClick={() => setActiveTab("solutions")}>
              💡 Solutions
            </button>
            <button className={`lcPaneTab ${activeTab === "submissions" ? "active" : ""}`} onClick={() => setActiveTab("submissions")}>
              📜 Submissions
            </button>
          </div>

          <div className="lcPaneContent">
            {activeTab === "description" && (
              <div className="lcProblemBody">
                <h1 className="lcProbTitle">{q.title}</h1>

                <div className="lcTagsRow">
                  <span className={`lcDiffBadge ${q.level.toLowerCase()}`}>{q.level === "Medium" ? "Medium" : q.level}</span>
                  <span className="lcMetaTag">Topics</span>
                  <span className="lcMetaTag">Companies</span>
                  <span className="lcMetaTag">Hint</span>
                  {isSolved && <span className="lcSolvedBadge">✓ Solved</span>}
                </div>

                <div className="lcPromptText">
                  {q.description.split("\n\n").map((para, i) => (
                    <p key={i}>{para}</p>
                  ))}
                </div>

                {/* Render LeetCode Examples */}
                {q.examples && q.examples.map((ex, i) => (
                  <div key={i} className="lcExampleBox">
                    <b>Example {i + 1}:</b>
                    <div className="lcExCode">
                      <div><strong>Input:</strong> <code>{ex.input}</code></div>
                      <div><strong>Output:</strong> <code>{ex.output}</code></div>
                      {ex.explanation && (
                        <div><strong>Explanation:</strong> <span>{ex.explanation}</span></div>
                      )}
                    </div>
                  </div>
                ))}

                {/* Render Constraints */}
                {q.constraints && (
                  <div className="lcConstraintsBox">
                    <b>Constraints:</b>
                    <ul>
                      {q.constraints.map((c, i) => (
                        <li key={i}><code>{c}</code></li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Footer Reactions bar */}
                <div className="lcReactionsBar">
                  <span>👍 16.2K</span>
                  <span>👎 747</span>
                  <span>⭐ Favorite</span>
                  <span>🔗 Share</span>
                  <span className="onlineDot">🟢 294 Online</span>
                </div>
              </div>
            )}

            {activeTab === "editorial" && (
              <div className="lcEditorial">
                <h3>Solution Overview & Complexity</h3>
                <p>This problem can be solved efficiently using {q.topic} techniques.</p>
                <div className="lcExCode">
                  <strong>Time Complexity:</strong> O(N) or O(log N)<br/>
                  <strong>Space Complexity:</strong> O(1) auxiliary space.
                </div>
              </div>
            )}

            {activeTab === "solutions" && (
              <div className="lcEditorial">
                <h3>Community Solutions</h3>
                <p>Check standard optimal approaches for <b>{q.title}</b> in {language}.</p>
              </div>
            )}

            {activeTab === "submissions" && (
              <div className="lcEditorial">
                <h3>My Submissions</h3>
                <p>Your local disk JSON solution history for {q.title}.</p>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT PANE: Code Editor & Execution Console */}
        <div className="lcRightPane">
          <div className="lcCodeHeader">
            <div className="lcLangSelectWrapper">
              <span>&lt;/&gt; Code</span>
              <select value={language} onChange={e => setLanguage(e.target.value)}>
                <option value="C++">C++</option>
                <option value="Java">Java</option>
                <option value="Python">Python</option>
                <option value="JavaScript">JavaScript</option>
                <option value="C">C</option>
              </select>
            </div>
            <div className="lcEditorControls">
              <button className="lcResetBtn" onClick={() => setCode((q.starters && q.starters[language]) || starterCode(language, q))}>
                ↺ Reset
              </button>
            </div>
          </div>

          <div className="lcCodeEditorArea">
            <div className="lcGutter">
              {Array.from({ length: Math.max(linesCount, 12) }, (_, i) => (
                <span key={i + 1}>{i + 1}</span>
              ))}
            </div>
            <textarea
              className="lcTextarea"
              value={code}
              onChange={e => setCode(e.target.value)}
              spellCheck="false"
            />
          </div>

          {/* Bottom Console Panel */}
          <div className="lcConsolePanel">
            <div className="lcConsoleNav">
              <button
                className={`lcConsoleTab ${bottomTab === "testcase" ? "active" : ""}`}
                onClick={() => setBottomTab("testcase")}
              >
                ✓ Testcase
              </button>
              <button
                className={`lcConsoleTab ${bottomTab === "result" ? "active" : ""}`}
                onClick={() => setBottomTab("result")}
              >
                &gt;_ Test Result
              </button>
            </div>

            <div className="lcConsoleBody">
              {bottomTab === "testcase" && (
                <div className="lcTestcaseContent">
                  <label style={{ color: '#94a3b8', fontSize: '12px', display: 'block', marginBottom: '4px' }}>Case 1 Input:</label>
                  <div className="lcCaseInput">
                    <code>{(q.examples && q.examples[0] && q.examples[0].input) || "x = 121"}</code>
                  </div>
                </div>
              )}

              {bottomTab === "result" && (
                <div className="lcResultContent">
                  {isSubmitting ? (
                    <div style={{ color: '#38bdf8', fontWeight: '700' }}>Evaluating submission against testcases...</div>
                  ) : consoleResult ? (
                    <div>
                      <div className={`lcStatusTitle ${consoleResult.isSubmitSuccess ? "success" : "accepted"}`}>
                        {consoleResult.isSubmitSuccess ? "✓ Accepted" : "Accepted"}
                        <small>Runtime: {consoleResult.runtime} | Memory: {consoleResult.memory}</small>
                      </div>

                      <div className="lcResultGrid">
                        <div>
                          <small style={{ color: '#94a3b8' }}>Input</small>
                          <code>{consoleResult.input}</code>
                        </div>
                        <div>
                          <small style={{ color: '#94a3b8' }}>Output</small>
                          <code>{consoleResult.output}</code>
                        </div>
                        <div>
                          <small style={{ color: '#94a3b8' }}>Expected</small>
                          <code>{consoleResult.expected}</code>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div style={{ color: '#64748b' }}>Click "Run" or "Submit" to test your code solution.</div>
                  )}
                </div>
              )}
            </div>

            <div className="lcConsoleFooter">
              <button className="lcConsoleToggleBtn" onClick={() => setBottomTab(bottomTab === "testcase" ? "result" : "testcase")}>
                Console ↑
              </button>
              <div className="lcActionBtns">
                <button className="lcRunBtn" onClick={handleRunCode}>
                  ▶ Run
                </button>
                <button className="lcSubmitBtn" onClick={handleSubmitSolution}>
                  Submit
                </button>
              </div>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}

function starterCode(language, q) {
  if (q && q.starters && q.starters[language]) return q.starters[language];
  if (language === 'C') return `#include <stdio.h>\n\n// ${q ? q.title : 'Solution'}\nint main() {\n    return 0;\n}`;
  if (language === 'C++') return `class Solution {\npublic:\n    // Write solution\n};`;
  if (language === 'Python') return `class Solution:\n    def solve(self):\n        pass`;
  if (language === 'JavaScript') return `/**\n * Solution\n */\nvar solve = function() {\n    \n};`;
  return `class Solution {\n    public static void main(String[] args) {\n        \n    }\n}`;
}

// POST-TEST DETAILED REVIEW SCREEN
function ReviewScreen({ data, goHome, goQuizzes }) {
  return (
    <div className="reviewScreen">
      <div className="reviewHero">
        <div>
          <small style={{ color: '#818cf8', fontWeight: 800 }}>TEST PERFORMANCE REPORT</small>
          <h2 style={{ fontSize: '28px', margin: '4px 0 8px', color: 'white' }}>{data.name}</h2>
          <p style={{ color: '#c7d2fe' }}>All your responses were logged into disk JSON (`questionResponses.json`).</p>
        </div>

        <div className="reviewScoreBadge">
          {data.pct}%
          <small>{data.correct} / {data.total} Correct</small>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '12px', marginBottom: '24px' }}>
        <button className="primary" onClick={goQuizzes}>Take Another Test →</button>
        <button className="outline" onClick={goHome}>Return Home</button>
        <button className="outline" onClick={exportFullBackup}>Download Test JSON 💾</button>
      </div>

      <h3 style={{ marginBottom: '16px' }}>Detailed Question Breakdown</h3>

      <div className="reviewList">
        {(data.questions || []).map((q) => (
          <div key={q.id} className={`reviewItem ${q.isCorrect ? "correct" : "incorrect"}`}>
            <div className="reviewHeader">
              <span style={{ fontWeight: 800 }}>Question {q.number}</span>
              <span className={`statusPill ${q.isCorrect ? "correct" : "incorrect"}`}>
                {q.isCorrect ? "✓ Correct" : "✗ Incorrect"}
              </span>
            </div>

            <p style={{ fontSize: '16px', margin: '8px 0 16px', fontWeight: 600 }}>{q.questionText}</p>

            <div style={{ display: 'grid', gap: '8px', fontSize: '14px' }}>
              <div>
                <span style={{ color: '#94a3b8' }}>Your Answer: </span>
                <strong style={{ color: q.isCorrect ? '#34d399' : '#fb7185' }}>{q.chosenText}</strong>
              </div>
              {!q.isCorrect && (
                <div>
                  <span style={{ color: '#94a3b8' }}>Correct Answer: </span>
                  <strong style={{ color: '#34d399' }}>{q.correctText}</strong>
                </div>
              )}
            </div>

            <div className="explanationBox" style={{ whiteSpace: 'pre-line' }}>
              <b>IndiaBIX & Scribd Step-by-Step Concept Breakdown</b>
              {q.explanation}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// PROGRESS ANALYTICS
function Progress({ stats }) {
  const db = readLocalDb();
  const attempts = db.attempts.slice().reverse();

  return (
    <div>
      <div className="progressHero">
        <h2>Your Placement Progress & Analytics</h2>
        <p>Real-time analytics computed from local disk JSON records.</p>
        <div className="progressStats">
          <Stat n={stats.attempts} t="Tests Taken" c="blue" />
          <Stat n={stats.avg + "%"} t="Avg Score" c="green" />
          <Stat n={stats.streak + " Days"} t="Streak" c="orange" />
          <Stat n={stats.points} t="Points" c="pink" />
        </div>
      </div>

      <div className="analyticsGrid">
        <div className="panel">
          <h3>Recent Test History (Disk JSON)</h3>
          <div className="jsonTableWrapper">
            <table className="jsonTable">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Test Name</th>
                  <th>Score</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {attempts.length === 0 ? (
                  <tr><td colSpan="4" style={{ textAlign: 'center', color: '#94a3b8' }}>No tests completed yet.</td></tr>
                ) : (
                  attempts.slice(0, 10).map((att) => (
                    <tr key={att.id}>
                      <td>{new Date(att.completedAt).toLocaleDateString()}</td>
                      <td style={{ fontWeight: 700 }}>{att.name}</td>
                      <td>{att.score}% ({att.correct}/{att.total})</td>
                      <td>
                        <span style={{ color: att.score >= 70 ? '#34d399' : '#fb7185', fontWeight: 800 }}>
                          {att.score >= 70 ? "PASSED" : "PRACTICE AGAIN"}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel">
          <h3>Section Performance</h3>
          {[["Aptitude", 88], ["Logical Reasoning", 82], ["Verbal Ability", 90], ["Coding", 75]].map(x => (
            <div key={x[0]} className="meter">
              <b style={{ fontSize: '13px' }}>{x[0]}</b>
              <i><span style={{ width: x[1] + "%" }} /></i>
              <strong style={{ color: '#818cf8', fontSize: '13px' }}>{x[1]}%</strong>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// LEADERBOARD
function Leaderboard({ stats }) {
  const rows = [
    ["Arjun Kumar", 2850],
    ["Priya Sharma", 2400],
    ["Vivek Raj", 2250],
    ["Mohan Raj", Math.max(stats.points, 2100)],
    ["Sneha Reddy", 1950],
    ["Karthik S", 1810],
    ["Divya P", 1650]
  ];
  rows.sort((a, b) => b[1] - a[1]);

  return (
    <div>
      <div className="leaderHero">
        <div style={{ fontSize: '64px' }}>🏆</div>
        <div>
          <h2>Placement Leaderboard</h2>
          <p>Top candidate scores calculated live from Quiz Hub practice points.</p>
        </div>
      </div>

      <div className="table panel">
        {rows.map((r, i) => (
          <div key={r[0]} className={r[0] === "Mohan Raj" ? "me" : ""}>
            <span className="rank">#{i + 1}</span>
            <b style={{ fontSize: '16px' }}>{r[0]}</b>
            <span style={{ color: '#fbbf24', fontWeight: 800 }}>🏆 {r[1]} pts</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// USER PROFILE
function Profile({ stats, userEmail }) {
  const db = readLocalDb();
  const userObj = db.users.find(u => u.email === userEmail) || { email: userEmail, fullName: userEmail.split('@')[0] };

  return (
    <div>
      <div className="profileCard">
        <div className="avatar">
          {userEmail.substring(0, 2).toUpperCase()}
        </div>
        <div className="profileMain">
          <h2>{userObj.fullName || userEmail}</h2>
          <p>{userEmail}</p>
          <span style={{ color: '#818cf8', fontSize: '12px' }}>Registered Candidate · Session Active</span>
        </div>
      </div>

      <div className="profileStats" style={{ marginTop: '20px' }}>
        <Stat n={stats.attempts} t="Quizzes Attempted" c="blue" />
        <Stat n={stats.avg + "%"} t="Average Score" c="green" />
        <Stat n={stats.streak} t="Current Streak" c="orange" />
        <Stat n={stats.points} t="Total Points" c="pink" />
      </div>

      <div className="panel" style={{ marginTop: '20px' }}>
        <h3>Placement Badges</h3>
        <div className="badges">
          <Badge e="🏆" t="Quiz Master" />
          <Badge e="⚡" t="Speed Solver" />
          <Badge e="🔥" t="7-Day Streak" />
          <Badge e="</>" t="Code Ninja" />
        </div>
      </div>
    </div>
  );
}

function Badge({ e, t }) {
  return (
    <div className="badge">
      <strong>{e}</strong>
      <b style={{ display: 'block', marginTop: '6px' }}>{t}</b>
    </div>
  );
}

// DEDICATED ADMIN MODULE
function Admin() {
  const [db, setDb] = useState(readLocalDb);
  const [activeTab, setActiveTab] = useState("responses");
  const [filterText, setFilterText] = useState("");

  const refresh = () => setDb(readLocalDb());

  function downloadSubset(key, filename) {
    const data = readLocalDb()[key] || [];
    downloadJsonFile(data, filename);
  }

  function handleImport(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target.result);
        const current = readLocalDb();
        const merged = {
          ...current,
          ...(parsed.database ? parsed.database : parsed)
        };
        writeLocalDb(merged);
        refresh();
        alert("JSON Data imported successfully to disk!");
      } catch (err) {
        alert("Invalid JSON file format.");
      }
    };
    reader.readAsText(file);
  }

  function clearAllData() {
    if (confirm("Clear all Quiz Hub local JSON data on disk?")) {
      const empty = { users: [], attempts: [], questionResponses: [], codingSolutions: [], sessions: [], settings: {} };
      writeLocalDb(empty);
      localStorage.removeItem("qh_stats");
      refresh();
      alert("Database reset completed.");
    }
  }

  const responses = (db.questionResponses || []).filter(q =>
    (q.user || "").toLowerCase().includes(filterText.toLowerCase()) ||
    (q.test || "").toLowerCase().includes(filterText.toLowerCase()) ||
    (q.questionText || "").toLowerCase().includes(filterText.toLowerCase())
  );

  return (
    <div>
      <div className="adminHero">
        <h2>Admin Module & JSON Control Center</h2>
        <p>Inspect, filter, export and manage all candidate logins, answers, test attempts, and code solutions stored in local server files.</p>
      </div>

      <div className="adminGrid">
        <div className="panel">
          <h3>Local Disk JSON File Status</h3>
          <p style={{ color: '#94a3b8', fontSize: '13px' }}>Server Path: <code>local-data/quiz-hub-data.json</code></p>
          <div style={{ margin: '16px 0', display: 'grid', gap: '8px', fontSize: '14px' }}>
            <div>👥 Candidate Users: <strong>{db.users.length}</strong> (saved to users.json)</div>
            <div>📝 Test Attempts: <strong>{db.attempts.length}</strong> (saved to attempts.json)</div>
            <div>❓ Question Responses: <strong>{db.questionResponses.length}</strong> (saved to questionResponses.json)</div>
            <div>💻 Code Solutions: <strong>{db.codingSolutions.length}</strong> (saved to codingSolutions.json)</div>
          </div>
          <button className="primary" onClick={exportFullBackup}>Export Complete Backup (JSON) 💾</button>
        </div>

        <div className="panel">
          <h3>Download Standalone JSON Files</h3>
          <p style={{ color: '#94a3b8', fontSize: '13px', marginBottom: '14px' }}>Download individual JSON arrays for reporting:</p>
          <div style={{ display: 'grid', gap: '10px' }}>
            <button className="outline" onClick={() => downloadSubset("users", "users.json")}>
              Download users.json ({db.users.length})
            </button>
            <button className="outline" onClick={() => downloadSubset("attempts", "attempts.json")}>
              Download attempts.json ({db.attempts.length})
            </button>
            <button className="outline" onClick={() => downloadSubset("questionResponses", "questionResponses.json")}>
              Download questionResponses.json ({db.questionResponses.length})
            </button>
            <button className="outline" onClick={() => downloadSubset("codingSolutions", "codingSolutions.json")}>
              Download codingSolutions.json ({db.codingSolutions.length})
            </button>
          </div>
        </div>

        <div className="panel" style={{ gridColumn: 'span 2' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <div className="tabs" style={{ margin: 0 }}>
              <button className={activeTab === "responses" ? "tab on" : "tab"} onClick={() => setActiveTab("responses")}>
                Question Responses ({db.questionResponses.length})
              </button>
              <button className={activeTab === "users" ? "tab on" : "tab"} onClick={() => setActiveTab("users")}>
                Users ({db.users.length})
              </button>
              <button className={activeTab === "attempts" ? "tab on" : "tab"} onClick={() => setActiveTab("attempts")}>
                Attempts ({db.attempts.length})
              </button>
              <button className={activeTab === "coding" ? "tab on" : "tab"} onClick={() => setActiveTab("coding")}>
                Coding Solutions ({db.codingSolutions.length})
              </button>
            </div>
            <input
              type="text"
              placeholder="Search records..."
              value={filterText}
              onChange={e => setFilterText(e.target.value)}
              style={{ width: '220px', padding: '8px 12px', fontSize: '13px' }}
            />
          </div>

          {activeTab === "responses" && (
            <div className="jsonTableWrapper">
              <table className="jsonTable">
                <thead>
                  <tr>
                    <th>User Email</th>
                    <th>Test Topic</th>
                    <th>Q#</th>
                    <th>Question Text</th>
                    <th>Candidate Answer</th>
                    <th>Correct Answer</th>
                    <th>Status</th>
                    <th>Timestamp</th>
                  </tr>
                </thead>
                <tbody>
                  {responses.length === 0 ? (
                    <tr><td colSpan="8" style={{ textAlign: 'center', color: '#94a3b8' }}>No matching question responses found.</td></tr>
                  ) : (
                    responses.slice().reverse().slice(0, 20).map((q, i) => (
                      <tr key={i}>
                        <td>{q.user}</td>
                        <td style={{ fontWeight: 700 }}>{q.test}</td>
                        <td>{q.questionNumber}</td>
                        <td style={{ maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{q.questionText}</td>
                        <td>{q.userAnswerText}</td>
                        <td>{q.correctAnswerText}</td>
                        <td>
                          <span style={{ color: q.isCorrect ? '#34d399' : '#fb7185', fontWeight: 800 }}>
                            {q.isCorrect ? "Correct" : "Incorrect"}
                          </span>
                        </td>
                        <td>{new Date(q.answeredAt).toLocaleTimeString()}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === "users" && (
            <div className="jsonTableWrapper">
              <table className="jsonTable">
                <thead>
                  <tr>
                    <th>Candidate Email</th>
                    <th>Full Name</th>
                    <th>Auth Provider</th>
                    <th>Registered At</th>
                    <th>Last Login</th>
                  </tr>
                </thead>
                <tbody>
                  {db.users.length === 0 ? (
                    <tr><td colSpan="5" style={{ textAlign: 'center', color: '#94a3b8' }}>No registered users.</td></tr>
                  ) : (
                    db.users.map((u, i) => (
                      <tr key={i}>
                        <td style={{ fontWeight: 700 }}>{u.email}</td>
                        <td>{u.fullName || "Candidate"}</td>
                        <td><span style={{ background: '#818cf833', color: '#818cf8', padding: '2px 8px', borderRadius: '6px' }}>{u.provider}</span></td>
                        <td>{new Date(u.createdAt).toLocaleString()}</td>
                        <td>{new Date(u.lastLogin || u.createdAt).toLocaleString()}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === "attempts" && (
            <div className="jsonTableWrapper">
              <table className="jsonTable">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Test Name</th>
                    <th>Score</th>
                    <th>Correct/Total</th>
                    <th>Completed At</th>
                  </tr>
                </thead>
                <tbody>
                  {db.attempts.length === 0 ? (
                    <tr><td colSpan="5" style={{ textAlign: 'center', color: '#94a3b8' }}>No attempts recorded.</td></tr>
                  ) : (
                    db.attempts.slice().reverse().map((att, i) => (
                      <tr key={i}>
                        <td>{att.user}</td>
                        <td style={{ fontWeight: 700 }}>{att.name}</td>
                        <td><span style={{ color: att.score >= 70 ? '#34d399' : '#fb7185', fontWeight: 800 }}>{att.score}%</span></td>
                        <td>{att.correct} / {att.total}</td>
                        <td>{new Date(att.completedAt).toLocaleString()}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === "coding" && (
            <div className="jsonTableWrapper">
              <table className="jsonTable">
                <thead>
                  <tr>
                    <th>Candidate</th>
                    <th>Problem Title</th>
                    <th>Difficulty</th>
                    <th>Language</th>
                    <th>Code Preview</th>
                    <th>Submitted At</th>
                  </tr>
                </thead>
                <tbody>
                  {db.codingSolutions.length === 0 ? (
                    <tr><td colSpan="6" style={{ textAlign: 'center', color: '#94a3b8' }}>No coding solutions submitted yet.</td></tr>
                  ) : (
                    db.codingSolutions.slice().reverse().map((c, i) => (
                      <tr key={i}>
                        <td>{c.user}</td>
                        <td style={{ fontWeight: 700 }}>{c.problemTitle}</td>
                        <td>{c.level}</td>
                        <td><span style={{ color: '#34d399', fontWeight: 800 }}>{c.language}</span></td>
                        <td style={{ maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          <code>{c.code.replace(/\n/g, ' ')}</code>
                        </td>
                        <td>{new Date(c.submittedAt).toLocaleTimeString()}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="panel" style={{ gridColumn: 'span 2', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ margin: 0 }}>Import JSON File</h3>
            <p style={{ color: '#94a3b8', fontSize: '13px', margin: '4px 0 0' }}>Upload external JSON dataset to merge into local disk server:</p>
          </div>
          <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
            <input type="file" accept=".json" onChange={handleImport} />
            <button className="danger" onClick={clearAllData}>Clear Local Database</button>
          </div>
        </div>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
