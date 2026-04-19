import express from "express";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";
import path from "path";

const db = new Database("skillgap.db");

// Initialize database
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE,
    password TEXT,
    name TEXT,
    target_role TEXT,
    career_stage TEXT DEFAULT 'Basic',
    skills TEXT,
    cached_analysis TEXT,
    cached_analysis_hash TEXT
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS progress (
    user_id INTEGER,
    item_title TEXT,
    completed INTEGER DEFAULT 0,
    PRIMARY KEY(user_id, item_title)
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS skill_progress (
    user_id INTEGER,
    skill_name TEXT,
    proficiency INTEGER DEFAULT 0,
    PRIMARY KEY(user_id, skill_name)
  )
`);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // Simple Auth API (In a real app, use proper hashing and sessions)
  app.post("/api/auth/login", (req, res) => {
    const { email, password } = req.body;
    const user = db.prepare("SELECT * FROM users WHERE email = ? AND password = ?").get(email, password);
    if (user) {
      res.json({ success: true, user });
    } else {
      res.status(401).json({ success: false, message: "Invalid credentials" });
    }
  });

  app.post("/api/auth/register", (req, res) => {
    const { email, password, name } = req.body;
    try {
      const info = db.prepare("INSERT INTO users (email, password, name) VALUES (?, ?, ?)").run(email, password, name);
      res.json({ success: true, userId: info.lastInsertRowid });
    } catch (e) {
      res.status(400).json({ success: false, message: "User already exists" });
    }
  });

  app.get("/api/user/:id", (req, res) => {
    const user = db.prepare("SELECT id, email, name, target_role, career_stage, skills, cached_analysis, cached_analysis_hash FROM users WHERE id = ?").get(req.params.id);
    if (user) {
      res.json(user);
    } else {
      res.status(404).json({ message: "User not found" });
    }
  });

  app.put("/api/user/:id", (req, res) => {
    const { target_role, skills, career_stage, name } = req.body;
    if (name !== undefined) {
      db.prepare("UPDATE users SET name = ? WHERE id = ?").run(name, req.params.id);
    }
    if (target_role !== undefined) {
      db.prepare("UPDATE users SET target_role = ? WHERE id = ?").run(target_role, req.params.id);
    }
    if (skills !== undefined) {
      db.prepare("UPDATE users SET skills = ? WHERE id = ?").run(JSON.stringify(skills), req.params.id);
    }
    if (career_stage !== undefined) {
      db.prepare("UPDATE users SET career_stage = ? WHERE id = ?").run(career_stage, req.params.id);
    }
    res.json({ success: true });
  });

  app.post("/api/user/:id/cache", (req, res) => {
    const { analysis, hash } = req.body;
    db.prepare("UPDATE users SET cached_analysis = ?, cached_analysis_hash = ? WHERE id = ?").run(JSON.stringify(analysis), hash, req.params.id);
    res.json({ success: true });
  });

  app.get("/api/progress/:userId", (req, res) => {
    const progress = db.prepare("SELECT item_title, completed FROM progress WHERE user_id = ?").all(req.params.userId);
    res.json(progress);
  });

  app.post("/api/progress/:userId", (req, res) => {
    const { item_title, completed } = req.body;
    db.prepare(`
      INSERT INTO progress (user_id, item_title, completed) 
      VALUES (?, ?, ?) 
      ON CONFLICT(user_id, item_title) DO UPDATE SET completed = excluded.completed
    `).run(req.params.userId, item_title, completed ? 1 : 0);
    res.json({ success: true });
  });

  app.get("/api/skill-progress/:userId", (req, res) => {
    const progress = db.prepare("SELECT skill_name, proficiency FROM skill_progress WHERE user_id = ?").all(req.params.userId);
    res.json(progress);
  });

  app.post("/api/skill-progress/:userId", (req, res) => {
    const { skill_name, proficiency } = req.body;
    db.prepare(`
      INSERT INTO skill_progress (user_id, skill_name, proficiency) 
      VALUES (?, ?, ?) 
      ON CONFLICT(user_id, skill_name) DO UPDATE SET proficiency = excluded.proficiency
    `).run(req.params.userId, skill_name, proficiency);
    res.json({ success: true });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(process.cwd(), "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(process.cwd(), "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
